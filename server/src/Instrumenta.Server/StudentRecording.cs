using System.Globalization;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Server;

/// <summary>
/// O ensaio como o aluno o baixa com a atividade aberta (D89, D96): sem nada que diga que há uma falha. Sai no formato
/// 3, que não tem as colunas de falha, e continua reproduzível, porque as saídas gravadas são as do processo, que a falha
/// não muda. Quando a atividade encerra, ele baixa o arquivo inteiro.
/// </summary>
internal static class StudentRecording
{
    private const string FaultSuffix = "_fault";

    public static async Task WriteAsync(string path, Stream output, CancellationToken cancellationToken)
    {
        await using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var reader = new StreamReader(file);
        await using var writer = new StreamWriter(output, leaveOpen: true) { NewLine = "\n" };

        long sampleEvery = 1;
        int columns = 0;
        int firstOutput = 0;
        int[]? kept = null;
        string[]? previous = null;
        while (await reader.ReadLineAsync(cancellationToken) is string line)
        {
            if (kept is null && line.StartsWith('#'))
            {
                if (line.StartsWith("#sample_every_steps=", StringComparison.Ordinal))
                {
                    sampleEvery = long.Parse(line.AsSpan(line.IndexOf('=', StringComparison.Ordinal) + 1), CultureInfo.InvariantCulture);
                }

                await writer.WriteLineAsync(Header(line).AsMemory(), cancellationToken);
                continue;
            }

            string[] fields = line.Split(',');
            if (kept is null)
            {
                columns = fields.Length;
                kept = [.. Enumerable.Range(0, columns).Where(i => !fields[i].EndsWith(FaultSuffix, StringComparison.Ordinal))];

                // As falhas ficam entre as entradas e as saídas; sem elas (um ensaio de antes), nada muda.
                firstOutput = Array.FindIndex(fields, f => f.EndsWith(FaultSuffix, StringComparison.Ordinal));
                await writer.WriteLineAsync(string.Join(',', kept.Select(i => fields[i])).AsMemory(), cancellationToken);
                continue;
            }

            if (fields.Length != columns || fields[^1].Length == 0)
            {
                break; // meia linha: o ensaio ainda está sendo gravado
            }

            // Uma linha que só existe porque a falha mudou diria quando ela entrou.
            bool sample = long.Parse(fields[0], CultureInfo.InvariantCulture) % sampleEvery == 0;
            if (sample || firstOutput < 0 || previous is null || !fields.AsSpan(2, firstOutput - 2).SequenceEqual(previous.AsSpan(2, firstOutput - 2)))
            {
                await writer.WriteLineAsync(string.Join(',', kept.Select(i => fields[i])).AsMemory(), cancellationToken);
            }

            previous = fields;
        }
    }

    private static string Header(string line)
    {
        const string Format = "#format=";
        const string InitialState = "#initial_state=";
        return line == Format + PlantRecorder.FormatName ? Format + PlantRecorder.FormatWithoutFaults
            : line.StartsWith(InitialState, StringComparison.Ordinal) ? InitialState + PlantSavedState.WithoutFaults(line[InitialState.Length..])
            : line;
    }
}
