using Microsoft.AspNetCore.StaticFiles;

namespace Instrumenta.Server;

/// <summary>
/// Cache dos arquivos cujo endereço muda junto com o conteúdo (Etapa 14A): os do build do web em <c>/assets</c>, com o hash
/// no nome, e o modelo 3D dos cenários. O navegador os guarda sem perguntar de novo. Os outros, como a página inicial, ele
/// confere a cada visita: sem isto, quem já abriu o site continuaria com o código antigo depois de uma atualização.
/// </summary>
internal static class ImmutableFiles
{
    public const string CacheControl = "public, max-age=31536000, immutable";

    public static StaticFileOptions Options { get; } = new()
    {
        // O ASP.NET responde 404 para extensões que não conhece; .hdr é a luz ambiente da cena 3D.
        ContentTypeProvider = new FileExtensionContentTypeProvider { Mappings = { [".hdr"] = "image/vnd.radiance" } },
        OnPrepareResponse = static file =>
        {
            file.Context.Response.Headers.CacheControl =
                file.Context.Request.Path.StartsWithSegments("/assets", StringComparison.OrdinalIgnoreCase)
                    ? CacheControl
                    : "no-cache";
        },
    };
}
