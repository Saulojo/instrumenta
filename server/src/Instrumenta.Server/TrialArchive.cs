using System.Buffers;
using System.Globalization;
using System.IO.Compression;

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
    public static IEnumerable<(string Entry, string Path)> Entries(IEnumerable<(string Group, IReadOnlyList<string> Files)> plants, bool all)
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
    public static async Task WriteAsync(Stream output, IEnumerable<(string Entry, string Path)> files, CancellationToken cancellationToken)
    {
        await using ZipArchive archive = await ZipArchive.CreateAsync(output, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: null, cancellationToken);
        foreach ((string entry, string path) in files)
        {
            FileStream file;
            try
            {
                file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            }
            catch (FileNotFoundException)
            {
                continue; // apagado neste meio-tempo, para dar lugar a um ensaio mais novo
            }

            await using (file)
            {
                long length = CompleteLength(file);
                await using Stream target = await archive.CreateEntry(entry, CompressionLevel.Fastest).OpenAsync(cancellationToken);
                await CopyAsync(file, target, length, cancellationToken);
            }
        }
    }

    /// <summary>Até o fim da última linha inteira: um ensaio em andamento pode ter meia linha no disco.</summary>
    private static long CompleteLength(FileStream file)
    {
        long end = file.Length;
        Span<byte> one = stackalloc byte[1];
        while (end > 0)
        {
            file.Position = end - 1;
            if (file.Read(one) == 1 && one[0] == '\n')
            {
                break;
            }

            end--;
        }

        file.Position = 0;
        return end;
    }

    private static async Task CopyAsync(FileStream source, Stream target, long length, CancellationToken cancellationToken)
    {
        byte[] buffer = ArrayPool<byte>.Shared.Rent(64 * 1024);
        try
        {
            while (length > 0)
            {
                int read = await source.ReadAsync(buffer.AsMemory(0, (int)Math.Min(buffer.Length, length)), cancellationToken);
                if (read == 0)
                {
                    break;
                }

                await target.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                length -= read;
            }
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }
}
