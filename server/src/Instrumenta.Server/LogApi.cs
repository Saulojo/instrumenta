using System.Globalization;
using System.Text;
using Instrumenta.Contracts;
using Instrumenta.Sessions;

namespace Instrumenta.Server;

/// <summary>
/// Log da planta em CSV (<c>GET /api/plants/{id}/log.csv</c>, Etapa 11): todos os eventos da sessão, do mais antigo ao
/// mais novo. Como no mapa de I/O (D45), colunas e tipos em inglês e números na cultura invariante.
/// </summary>
internal static class LogApi
{
    public const string CsvHeader = "timeUtc,firstUtc,count,event,author,details";

    private const string AuthorArgument = "author";

    public static void MapLogApi(this RouteGroupBuilder plants) => plants.MapGet("/{id:guid}/log.csv", GetCsv);

    private static IResult GetCsv(Guid id, HttpContext context, PlantDirectory directory, TimeProvider time)
    {
        if (directory.View(Caller.Of(context), id) is not { } plant)
        {
            return SimulationApi.PlantNotFound();
        }

        plant.Touch();
        string name = string.Create(CultureInfo.InvariantCulture, $"{plant.ScenarioId}-log-{time.GetUtcNow():yyyyMMdd-HHmmss}.csv");

        // Com a marca de UTF-8, o Excel lê os acentos dos nomes.
        return Results.File([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(ToCsv(plant.Events.All().Where(e => !e.Restricted || Caller.Of(context).CanObserve(plant))))], "text/csv; charset=utf-8", name);
    }

    internal static string ToCsv(IEnumerable<PlantEvent> events)
    {
        var text = new StringBuilder(CsvHeader).Append('\n');
        foreach (PlantEvent entry in events)
        {
            text.AppendJoin(
                ',',
                Time(entry.TimeUtc),
                Time(entry.FirstUtc),
                entry.Count.ToString(CultureInfo.InvariantCulture),
                entry.Kind,
                Cell(entry.Arguments.FirstOrDefault(a => a.Name == AuthorArgument).Value ?? ""),
                Cell(string.Join("; ", entry.Arguments.Where(a => a.Name != AuthorArgument).Select(a => $"{a.Name}={a.Value}"))));
            text.Append('\n');
        }

        return text.ToString();
    }

    private static string Time(DateTimeOffset time) => time.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);

    /// <summary>
    /// Uma célula com texto escrito por pessoas. O que uma planilha leria como fórmula (<c>=</c>, <c>+</c>, <c>-</c>,
    /// <c>@</c> no começo) ganha um apóstrofo (OWASP, "CSV Injection").
    /// </summary>
    private static string Cell(string value)
    {
        string safe = value is ['=' or '+' or '-' or '@' or '\t' or '\r', ..] ? "'" + value : value;
        return safe.AsSpan().IndexOfAny(",\"\n\r") >= 0 ? "\"" + safe.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"" : safe;
    }
}
