using System.Text.Json;

namespace Instrumenta.Core.Scenarios;

/// <summary>Parte do esquema que descreve a seção <c>hmi</c> (D39).</summary>
public static partial class ScenarioSchemaWriter
{
    private static void WriteHmiProperty(Utf8JsonWriter writer)
    {
        writer.WriteStartObject("hmi");
        writer.WriteString("$ref", "#/$defs/hmi");
        writer.WriteString("description", "IHM web: distúrbios que o operador comanda e saídas que viram alarme.");
        writer.WriteEndObject();
    }

    private static void WriteHmiDefinitions(Utf8JsonWriter writer)
    {
        writer.WriteStartObject("hmi");
        writer.WriteString("type", "object");
        writer.WriteBoolean("additionalProperties", false);
        writer.WriteStartObject("properties");
        WriteArrayOf(writer, "disturbances", "disturbance", "Entradas externas que o operador muda pela IHM. Não podem ser comandadas pelo mapa Modbus.");
        WriteArrayOf(writer, "alarms", "alarm", "Saídas externas que, ativas (≥ 0,5), aparecem como alarme.");
        writer.WriteStartObject("overview");
        writer.WriteString("type", "array");
        writer.WriteNumber("maxItems", 4);
        writer.WriteBoolean("uniqueItems", true);
        writer.WriteStartObject("items");
        writer.WriteString("type", "string");
        writer.WriteEndObject();
        writer.WriteString("description", "Medições que o painel da turma mostra em cada planta: sinais dos input registers. Sem o campo, os dois primeiros.");
        writer.WriteEndObject();
        writer.WriteEndObject();
        writer.WriteEndObject();

        writer.WriteStartObject("disturbance");
        writer.WriteString("type", "object");
        writer.WriteBoolean("additionalProperties", false);
        WriteStringArray(writer, "required", ["input"]);
        writer.WriteStartObject("properties");
        WriteSimple(writer, "input", "string", "Nome da entrada externa.");
        WriteNumberWithDefault(writer, "min", 0, "Menor valor, na unidade da planta.");
        WriteNumberWithDefault(writer, "max", 1, "Maior valor, na unidade da planta. Maior que min.");
        WriteSimple(writer, "unit", "string", "Unidade de engenharia mostrada na IHM.");
        WriteNumberWithDefault(writer, "unitFactor", 1, "Valor de engenharia = valor do sinal × fator. Diferente de 0.");
        writer.WriteEndObject();
        writer.WriteEndObject();

        writer.WriteStartObject("alarm");
        writer.WriteString("type", "object");
        writer.WriteBoolean("additionalProperties", false);
        WriteStringArray(writer, "required", ["signal", "priority"]);
        writer.WriteStartObject("properties");
        WriteSimple(writer, "signal", "string", "Nome da saída externa.");
        writer.WriteStartObject("priority");
        writer.WriteString("type", "integer");
        writer.WriteNumber("minimum", AlarmPriority.Highest);
        writer.WriteNumber("maximum", AlarmPriority.Lowest);
        writer.WriteString("description", "Prioridade do alarme (D50): 1 é a mais alta, 3 a mais baixa. A IHM a mostra por cor, forma e número.");
        writer.WriteEndObject();
        writer.WriteEndObject();
        writer.WriteEndObject();
    }
}
