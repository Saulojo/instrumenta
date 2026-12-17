using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using IndustrialSim.Contracts;

namespace IndustrialSim.Server;

/// <summary>
/// CPU e memória do processo e da máquina (<c>GET /api/simulation/host</c>, Etapa 9A), para o ensaio de carga
/// registrar o que a VM gasta. No Linux, a memória da máquina vem de <c>/proc/meminfo</c>; nos outros sistemas, do
/// coletor de lixo (o total que o processo pode usar e quanto a máquina tinha em uso na última coleta).
/// </summary>
internal static class HostMetrics
{
    private const string MemInfoPath = "/proc/meminfo";

    public static HostMetricsResponse Read()
    {
        using Process process = Process.GetCurrentProcess();
        (long? total, long? available) = OperatingSystem.IsLinux() && File.Exists(MemInfoPath)
            ? ParseMemInfo(File.ReadAllText(MemInfoPath))
            : FromGc();

        return new HostMetricsResponse(
            RuntimeInformation.OSDescription,
            RuntimeInformation.ProcessArchitecture.ToString(),
            Environment.ProcessorCount,
            (DateTime.Now - process.StartTime).TotalSeconds,
            process.TotalProcessorTime.TotalSeconds,
            process.WorkingSet64,
            total,
            available);
    }

    /// <summary>Lê <c>MemTotal</c> e <c>MemAvailable</c> (em kB) de um texto no formato de <c>/proc/meminfo</c>.</summary>
    internal static (long? TotalBytes, long? AvailableBytes) ParseMemInfo(string text)
    {
        long? total = null;
        long? available = null;
        foreach (string line in text.Split('\n'))
        {
            // Ex.: "MemAvailable:   11873456 kB"
            int colon = line.IndexOf(':', StringComparison.Ordinal);
            if (colon <= 0)
            {
                continue;
            }

            string key = line[..colon];
            if (key is not ("MemTotal" or "MemAvailable"))
            {
                continue;
            }

            string[] parts = line[(colon + 1)..].Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 2 && parts[1] == "kB" && long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out long kb))
            {
                if (key == "MemTotal")
                {
                    total = kb * 1024;
                }
                else
                {
                    available = kb * 1024;
                }
            }
        }

        return (total, available);
    }

    private static (long? TotalBytes, long? AvailableBytes) FromGc()
    {
        GCMemoryInfo info = GC.GetGCMemoryInfo();
        long total = info.TotalAvailableMemoryBytes;
        return total > 0 ? (total, Math.Max(0, total - info.MemoryLoadBytes)) : (null, null);
    }
}
