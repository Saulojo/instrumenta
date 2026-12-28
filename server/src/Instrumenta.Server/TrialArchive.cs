using System.Buffers;
using System.Globalization;
using System.IO.Compression;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Server;

/// <summary>ZIP com os ensaios de uma atividade (D93): um CSV por planta, com o nome do aluno ou da equipe.</summary>
internal static class TrialArchive
{
    private const string Extension = ".csv";

    /// <summary>Caracteres que o Windows não aceita em nomes de arquivo; os outros sistemas aceitam o que sobra.</summary>
    private static readonly SearchValues<char> Forbidden = SearchValues.Create("<>:\"/\\|?*");

    /// <summary>Nomes reservados do Windows, com qualquer extensão.</summary>
    private static readonly HashSet<string> Reserved = new(
        ["CON", "PRN", "AUX", "NUL", .. Enumerable.Range(1, 9).SelectMany(n => new[] { $"COM{n}", $"LPT{n}" })], StringComparer.OrdinalIgnoreCase);

    /// <summary>Um nome escrito por uma pessoa, pronto para ser nome de arquivo.</summary>
    public static string SafeName(string name)
    {
        string safe = string.Concat(name.Select(c => char.IsControl(c) || Forbidden.Contains(c) ? '-' : c)).Trim().TrimEnd('.').TrimEnd();
        return safe.Length == 0 ? "_" : Reserved.Contains(safe.Split('.')[0].TrimEnd()) ? "_" + safe : safe;
    }

    /// <summary>
    /// Arquivos do ZIP: o último ensaio de cada planta ou, com <paramref name="all"/>, todos, numerados do mais antigo ao
    /// mais novo. Nomes iguais ganham um número entre parênteses.
    /// </summary>
    public static IEnumerable<(string Entry, string FileName)> Entries(IEnumerable<(string Group, IReadOnlyList<string> Files)> plants, bool all)
    {
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach ((string group, IReadOnlyList<string> files) in plants)
        {
            string name = SafeName(group);
            for (int n = 2; !used.Add(name); n++)
            {
                name = string.Create(CultureInfo.InvariantCulture, $"{SafeName(group)} ({n})");
            }

            if (!all && files.Count > 0)
            {
                yield return (name + Extension, files[^1]);
            }

            for (int i = 0; all && i < files.Count; i++)
            {
                yield return (string.Create(CultureInfo.InvariantCulture, $"{name} - {i + 1}{Extension}"), files[i]);
            }
        }
    }

    /// <summary>Escreve o ZIP direto na resposta, sem montá-lo na memória nem no disco.</summary>
    public static async Task WriteAsync(Stream output, RecordingStore store, IEnumerable<(string Entry, string FileName)> files, CancellationToken cancellationToken)
    {
        await using ZipArchive archive = await ZipArchive.CreateAsync(output, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: null, cancellationToken);
        foreach ((string entry, string fileName) in files)
        {
            if (store.Open(fileName) is not { } trial)
            {
                continue; // apagado neste meio-tempo, para dar lugar a um ensaio mais novo
            }

            await using (trial.Stream)
            {
                await using Stream target = await archive.CreateEntry(entry, CompressionLevel.Fastest).OpenAsync(cancellationToken);
                await CopyLinesAsync(trial.Stream, target, cancellationToken);
            }
        }
    }

    /// <summary>
    /// Copia até o fim da última linha inteira: um ensaio em andamento, ou cortado por uma queda, pode ter meia linha no fim.
    /// </summary>
    private static async Task CopyLinesAsync(Stream source, Stream target, CancellationToken cancellationToken)
    {
        byte[] buffer = ArrayPool<byte>.Shared.Rent(64 * 1024);
        using var pending = new MemoryStream(); // o começo de uma linha que ainda não terminou
        try
        {
            for (int read; (read = await source.ReadAsync(buffer, cancellationToken)) > 0;)
            {
                int complete = buffer.AsSpan(0, read).LastIndexOf((byte)'\n') + 1;
                if (complete > 0)
                {
                    await target.WriteAsync(pending.GetBuffer().AsMemory(0, (int)pending.Length), cancellationToken);
                    await target.WriteAsync(buffer.AsMemory(0, complete), cancellationToken);
                    pending.SetLength(0);
                }

                pending.Write(buffer, complete, read - complete);
            }
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }
}
