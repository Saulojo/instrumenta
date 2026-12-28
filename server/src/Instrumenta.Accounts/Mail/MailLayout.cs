using System.Globalization;
using System.Net;
using System.Reflection;
using System.Text.Json;

namespace Instrumenta.Accounts.Mail;

/// <summary>Partes de um e-mail de ação, já no idioma de quem recebe.</summary>
internal sealed record MailContent(
    string Language, string Title, string Intro, string Action, string Link, string LinkFallback, string Notes, string Footer);

/// <summary>
/// Desenho dos e-mails: um título, uma frase, um botão e, embaixo, o mesmo link por extenso, para quem não consegue
/// usar o botão. Tabelas e estilos em cada elemento, porque vários programas de e-mail (o Outlook clássico, por
/// exemplo) ignoram o resto. Sem imagens: muitos programas as bloqueiam até a pessoa liberar. O endereço por extenso
/// é só texto: se o serviço de envio trocar o destino dos links para contar cliques, um texto que mostra um endereço e
/// leva a outro pareceria golpe.
/// </summary>
/// <remarks>As cores, fontes e medidas vêm de <c>docs/design/tokens.json</c>, embutido no programa (D46).</remarks>
internal static class MailLayout
{
    private static readonly JsonElement Tokens = LoadTokens();

    /// <summary>O e-mail em HTML.</summary>
    public static string ToHtml(MailContent content)
    {
        string link = WebUtility.HtmlEncode(content.Link);
        string font = $"font-family:{Token("font", "family-base")}";
        string small = $"{font};font-size:{Pixels("font-size", "sm")};line-height:{Token("font", "line-height-base")}";
        string body = $"{font};font-size:{Pixels("font-size", "md")};line-height:{Token("font", "line-height-base")}";
        string gap = Pixels("space", "6");
        return $$"""
            <!DOCTYPE html>
            <html lang="{{WebUtility.HtmlEncode(content.Language)}}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light dark">
            <meta name="supported-color-schemes" content="light dark">
            <title>{{WebUtility.HtmlEncode(content.Title)}}</title>
            <style>
            @media (prefers-color-scheme: dark) {
              .bg { background-color: {{Dark("bg")}} !important; }
              .card { background-color: {{Dark("surface")}} !important; border-color: {{Dark("border")}} !important; }
              .text { color: {{Dark("text")}} !important; }
              .muted { color: {{Dark("text-muted")}} !important; }
              .link { color: {{Dark("accent")}} !important; }
              .button { background-color: {{Dark("accent")}} !important; }
              .button a { color: {{Dark("on-accent")}} !important; }
            }
            </style>
            </head>
            <body class="bg" style="margin:0;padding:0;background-color:{{Light("bg")}}">
            <table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:{{Light("bg")}}">
            <tr><td align="center" style="padding:{{gap}} {{Pixels("space", "4")}}">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
            <tr><td class="text" style="padding:0 0 {{Pixels("space", "4")}};{{body}};font-weight:{{Token("font", "weight-bold")}};color:{{Light("text")}}">Instrumenta</td></tr>
            <tr><td class="card" style="padding:{{Pixels("space", "8")}} {{gap}};background-color:{{Light("surface")}};border:{{Token("line-width", "border")}} solid {{Light("border")}};border-radius:{{Token("radius", "md")}}">
            <h1 class="text" style="margin:0 0 {{Pixels("space", "3")}};{{font}};font-size:{{Pixels("font-size", "xl")}};line-height:{{Token("font", "line-height-tight")}};font-weight:{{Token("font", "weight-bold")}};color:{{Light("text")}}">{{WebUtility.HtmlEncode(content.Title)}}</h1>
            <p class="text" style="margin:0 0 {{gap}};{{body}};color:{{Light("text")}}">{{WebUtility.HtmlEncode(content.Intro)}}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr><td class="button" align="center" bgcolor="{{Light("accent")}}" style="padding:{{Pixels("space", "3")}} {{gap}};background-color:{{Light("accent")}};border-radius:{{Token("radius", "sm")}}">
            <a href="{{link}}" style="display:inline-block;{{body}};font-weight:{{Token("font", "weight-bold")}};color:{{Light("on-accent")}};text-decoration:none">{{WebUtility.HtmlEncode(content.Action)}}</a>
            </td></tr>
            </table>
            <p class="muted" style="margin:{{gap}} 0 0;{{small}};color:{{Light("text-muted")}}">{{WebUtility.HtmlEncode(content.Notes)}}</p>
            <p class="muted" style="margin:{{gap}} 0 {{Pixels("space", "1")}};{{small}};color:{{Light("text-muted")}}">{{WebUtility.HtmlEncode(content.LinkFallback)}}</p>
            <p class="link" style="margin:0;{{small}};word-break:break-all;color:{{Light("accent")}}">{{link}}</p>
            </td></tr>
            <tr><td class="muted" style="padding:{{Pixels("space", "4")}} 0 0;{{small}};color:{{Light("text-muted")}}">{{WebUtility.HtmlEncode(content.Footer)}}</td></tr>
            </table>
            </td></tr>
            </table>
            </body>
            </html>

            """.ReplaceLineEndings("\n");
    }

    /// <summary>O mesmo e-mail só em texto, para quem não abre HTML; sem ele, a mensagem também parece mais com spam.</summary>
    public static string ToText(MailContent content) =>
        $"{content.Title}\n\n{content.Intro}\n\n{content.Action}:\n\n{content.Link}\n\n{content.Notes}\n\n{content.Footer}\n";

    private static string Light(string name) => Tokens.GetProperty("color").GetProperty("light").GetProperty(name).GetString()!;

    private static string Dark(string name) => Tokens.GetProperty("color").GetProperty("dark").GetProperty(name).GetString()!;

    private static string Token(string group, string name)
    {
        JsonElement value = Tokens.GetProperty(group).GetProperty(name);
        return value.ValueKind == JsonValueKind.String ? value.GetString()! : value.GetRawText();
    }

    /// <summary>Uma medida em rem, em pixels: vários programas de e-mail não conhecem rem.</summary>
    private static string Pixels(string group, string name)
    {
        string rem = Token(group, name).Replace("rem", "", StringComparison.Ordinal);
        return $"{(16 * double.Parse(rem, CultureInfo.InvariantCulture)).ToString(CultureInfo.InvariantCulture)}px";
    }

    private static JsonElement LoadTokens()
    {
        using Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("tokens.json")
            ?? throw new InvalidOperationException("tokens.json não está embutido no programa.");
        using var document = JsonDocument.Parse(stream);
        return document.RootElement.Clone();
    }
}
