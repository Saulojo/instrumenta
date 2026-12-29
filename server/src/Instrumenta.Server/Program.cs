using Instrumenta.Accounts;
using Instrumenta.Contracts;
using Instrumenta.Server;

var builder = WebApplication.CreateBuilder(args);

// Relógio injetável, para os testes poderem fixar a hora.
builder.Services.AddSingleton(TimeProvider.System);

// Contas (Etapa 10): sem banco configurado, o servidor funciona só com visitantes.
AccountsOptions accounts = builder.Configuration.GetSection(AccountsOptions.SectionName).Get<AccountsOptions>() ?? new AccountsOptions();
builder.Services.AddSingleton(accounts);
builder.Services.AddAccountLimits(accounts);
if (accounts.Enabled)
{
    builder.Services.AddAccounts(accounts);
}

// Plantas em execução: cenários, laço de tempo real e gerenciador (Etapa 5). Depois das contas: o host para os
// serviços na ordem contrária, e o estado final das plantas ainda precisa ir ao banco.
builder.Services.AddPlants(builder.Configuration, accounts);
builder.Services.AddSimulation(builder.Configuration, builder.Environment);

var app = builder.Build();

// IP real do navegador quando o servidor está atrás do Caddy (Etapa 9A); antes de tudo que lê o IP.
app.UseForwardedHeaders(ProxyHeaders.CreateOptions());

// Build do web (Vite) copiado para wwwroot.
app.UseDefaultFiles();
app.UseStaticFiles(ImmutableFiles.Options);

// WebSocket da planta (Etapa 7), na mesma porta do site: /api/plants/{id}/ws.
app.UseWebSockets();

// Pedidos que mudam algo e WebSockets só da própria página: outro site não age com a sessão de quem o visita.
app.UseSameOriginGuard();
app.UseRateLimiter();
if (accounts.Enabled)
{
    AccountsServices.WarnAboutMissingSettings(accounts, app.Logger);
    app.UseAuthentication();
}

app.MapGet("/api/health", (TimeProvider time) =>
    new HealthResponse(ServerVersion.Current, time.GetUtcNow()));

app.MapSimulationApi();
app.MapInvitesApi();
if (accounts.Enabled)
{
    app.MapClassesApi();
}

app.MapAccountApi(accounts);

// Rotas /api desconhecidas devolvem 404; o resto cai na página do web (SPA).
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html", ImmutableFiles.Options);

app.Run();
