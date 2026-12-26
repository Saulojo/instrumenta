using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using Instrumenta.Accounts.Tests;
using Microsoft.Win32;
using Npgsql;

[assembly: AssemblyFixture(typeof(PostgresServer))]

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// PostgreSQL só dos testes: um servidor novo numa pasta temporária, em 127.0.0.1 e porta livre, com os programas
/// instalados na máquina. Não usa nem altera o serviço instalado, e não precisa de senha.
/// </summary>
/// <remarks>Os programas são procurados em <c>INSTRUMENTA_PGBIN</c>, <c>PGBIN</c> e nos lugares de instalação.</remarks>
public sealed class PostgresServer : IAsyncLifetime
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "instrumenta-pg-" + Guid.NewGuid().ToString("N"));
    private int _port;

    /// <summary>Pasta com <c>initdb</c>, <c>pg_ctl</c>, <c>pg_dump</c> e <c>psql</c>.</summary>
    public static string BinDirectory { get; } = FindBinaries();

    public int Port => _port;

    public async ValueTask InitializeAsync()
    {
        string data = Path.Combine(_directory, "data");
        Directory.CreateDirectory(_directory);
        await RunAsync("initdb", "-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--locale=C", "--no-sync");
        for (int attempt = 1; ; attempt++)
        {
            _port = FreePort();
            string server = $"-p {_port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off -c max_connections=200";
            try
            {
                await RunAsync("pg_ctl", "start", "-w", "-D", data, "-l", Path.Combine(_directory, "server.log"), "-o", server);
                return;
            }
            catch (InvalidOperationException) when (attempt < 3)
            {
                // Outro programa tomou a porta entre a escolha e o uso: tenta outra.
            }
        }
    }

    public async ValueTask DisposeAsync()
    {
        NpgsqlConnection.ClearAllPools();
        await RunAsync("pg_ctl", "stop", "-m", "immediate", "-w", "-D", Path.Combine(_directory, "data"));
        Directory.Delete(_directory, recursive: true);
    }

    /// <summary>Conexão com um banco novo, que a primeira migração cria.</summary>
    public string NewDatabase() => ConnectionString("t_" + Guid.NewGuid().ToString("N"));

    public string ConnectionString(string database) =>
        $"Host=127.0.0.1;Port={_port};Username=postgres;Database={database};Maximum Pool Size=10;Timeout=5";

    /// <summary>Roda um comando no banco de manutenção.</summary>
    public async Task ExecuteAsync(string sql)
    {
        await using var connection = new NpgsqlConnection(ConnectionString("postgres"));
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    /// <summary>Roda <c>pg_dump</c> ou <c>pg_restore</c> neste servidor.</summary>
    public Task RunToolAsync(string program, params string[] arguments) =>
        RunAsync(program, ["--host=127.0.0.1", $"--port={_port}", "--username=postgres", .. arguments]);

    private static async Task RunAsync(string program, params string[] arguments)
    {
        // Sem redirecionar a saída: o servidor iniciado pelo pg_ctl herdaria o pipe e a leitura não terminaria.
        var start = new ProcessStartInfo(Path.Combine(BinDirectory, program)) { UseShellExecute = false, CreateNoWindow = true };
        foreach (string argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        using Process process = Process.Start(start)!;
        await process.WaitForExitAsync();
        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException($"{program} terminou com o código {process.ExitCode}.");
        }
    }

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    private static string FindBinaries()
    {
        string executable = OperatingSystem.IsWindows() ? "initdb.exe" : "initdb";
        return Candidates().FirstOrDefault(d => File.Exists(Path.Combine(d, executable)))
            ?? throw new InvalidOperationException(
                "PostgreSQL não encontrado. Instale o PostgreSQL 16 ou mais novo, ou aponte INSTRUMENTA_PGBIN para a pasta bin dele.");
    }

    private static IEnumerable<string> Candidates()
    {
        foreach (string variable in new[] { "INSTRUMENTA_PGBIN", "PGBIN" })
        {
            if (Environment.GetEnvironmentVariable(variable) is { Length: > 0 } directory)
            {
                yield return directory;
            }
        }

        if (OperatingSystem.IsWindows())
        {
            using RegistryKey? installations = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\PostgreSQL\Installations");
            foreach (string name in installations?.GetSubKeyNames().OrderDescending(StringComparer.Ordinal) ?? Enumerable.Empty<string>())
            {
                using RegistryKey? installation = installations!.OpenSubKey(name);
                if (installation?.GetValue("Base Directory") is string directory)
                {
                    yield return Path.Combine(directory, "bin");
                }
            }
        }
        else if (Directory.Exists("/usr/lib/postgresql"))
        {
            foreach (string version in Directory.GetDirectories("/usr/lib/postgresql").OrderDescending(StringComparer.Ordinal))
            {
                yield return Path.Combine(version, "bin");
            }
        }
    }
}
