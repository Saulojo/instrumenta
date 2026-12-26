namespace Instrumenta.Accounts;

/// <summary>Contas (seção <c>Accounts</c> do appsettings, Etapa 10).</summary>
public sealed record AccountsOptions
{
    public const string SectionName = "Accounts";

    /// <summary>
    /// Conexão com o PostgreSQL. Vazia, o servidor funciona sem contas: só com visitantes (D13).
    /// </summary>
    public string ConnectionString { get; init; } = "";

    /// <summary>
    /// Endereço público do site (ex.: <c>https://instrumenta.exemplo.org</c>), usado nos links dos e-mails. Vazio, vale
    /// o endereço da requisição, o que só serve ao desenvolvimento: quem pede poderia escolher o host do link.
    /// </summary>
    public string PublicUrl { get; init; } = "";

    /// <summary>
    /// Pasta das chaves que protegem o cookie de sessão e os códigos dos e-mails; vazia para o padrão do ASP.NET
    /// Core. Precisa sobreviver a reinícios e atualizações do serviço.
    /// </summary>
    public string KeysDirectory { get; init; } = "";

    /// <summary>Validade dos links dos e-mails (confirmação e senha nova).</summary>
    public TimeSpan EmailLinkLifetime { get; init; } = TimeSpan.FromHours(6);

    /// <summary>Uma conta cujo e-mail nunca foi confirmado é apagada depois deste tempo.</summary>
    public TimeSpan UnconfirmedAccountLifetime { get; init; } = TimeSpan.FromDays(7);

    public MailOptions Mail { get; init; } = new();

    public AccountRateLimits Limits { get; init; } = new();

    /// <summary>Provedores de login social; só aparecem os que têm identificador e segredo.</summary>
    public ExternalLoginOptions Google { get; init; } = new();

    public ExternalLoginOptions Microsoft { get; init; } = new();

    public ExternalLoginOptions GitHub { get; init; } = new();

    public bool Enabled => !string.IsNullOrWhiteSpace(ConnectionString);
}

/// <summary>Aplicativo OAuth registrado num provedor.</summary>
public sealed record ExternalLoginOptions
{
    public string ClientId { get; init; } = "";

    public string ClientSecret { get; init; } = "";

    public bool Enabled => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}

/// <summary>Envio de e-mail: por SMTP ou, no desenvolvimento e nos testes, em arquivos <c>.eml</c>.</summary>
public sealed record MailOptions
{
    /// <summary>Servidor SMTP; vazio para não enviar.</summary>
    public string Host { get; init; } = "";

    /// <summary>Porta: 587 com STARTTLS ou 465 com TLS direto. A conexão é sempre cifrada.</summary>
    public int Port { get; init; } = 587;

    public string UserName { get; init; } = "";

    public string Password { get; init; } = "";

    /// <summary>Remetente.</summary>
    public string From { get; init; } = "";

    /// <summary>Se preenchida, cada mensagem vira um arquivo nesta pasta e nada é enviado.</summary>
    public string PickupDirectory { get; init; } = "";

    public bool Enabled =>
        !string.IsNullOrWhiteSpace(PickupDirectory) || (!string.IsNullOrWhiteSpace(Host) && !string.IsNullOrWhiteSpace(From));
}

/// <summary>
/// Limites contra abuso nas contas. Os por IP são folgados porque um laboratório inteiro pode sair por um IP só
/// (NAT); a proteção de cada conta é a recusa depois de senhas erradas (<see cref="FailedLogins"/>).
/// </summary>
public sealed record AccountRateLimits
{
    /// <summary>Tentativas de login e de uso de códigos por IP e por minuto.</summary>
    public int AttemptsPerMinute { get; init; } = 60;

    /// <summary>Pedidos que mandam e-mail (cadastro, reenvio, senha nova) por IP e por hora.</summary>
    public int MailRequestsPerHour { get; init; } = 60;

    /// <summary>E-mails para o mesmo endereço por hora.</summary>
    public int MailsPerAddressPerHour { get; init; } = 5;

    /// <summary>
    /// Senhas erradas de um IP para um mesmo e-mail até novas tentativas serem recusadas; de todos os IPs juntos, o
    /// limite é <see cref="FailedLogins.AllAddressesFactor"/> vezes este.
    /// </summary>
    public int MaxFailedPasswords { get; init; } = 5;

    /// <summary>Por quanto tempo as tentativas ficam recusadas.</summary>
    public TimeSpan LockoutDuration { get; init; } = TimeSpan.FromMinutes(5);
}
