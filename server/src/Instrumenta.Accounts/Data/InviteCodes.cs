using System.Security.Cryptography;

namespace Instrumenta.Accounts.Data;

/// <summary>
/// Códigos de acesso a uma planta (D81): 8 caracteres do alfabeto Base32 de Crockford
/// (https://www.crockford.com/base32.html), que não tem I, L, O e U; quem digita O, I ou L é entendido como 0, 1 e 1.
/// </summary>
public static class InviteCodes
{
    /// <summary>Caracteres de um código, sem o traço.</summary>
    public const int Length = 8;

    private const string Alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

    public static string Create() => RandomNumberGenerator.GetString(Alphabet, Length);

    /// <summary>Como o código aparece na tela: <c>4K9T-TQ2H</c>.</summary>
    public static string Format(string code)
    {
        ArgumentNullException.ThrowIfNull(code);
        return $"{code[..(Length / 2)]}-{code[(Length / 2)..]}";
    }

    /// <summary>O código digitado, sem espaços nem traços e em maiúsculas; nulo se não tem a forma de um código.</summary>
    public static string? Normalize(string? text)
    {
        if (text is null || text.Length > 4 * Length)
        {
            return null;
        }

        char[] code = [.. text.Where(c => c != '-' && !char.IsWhiteSpace(c)).Select(c => char.ToUpperInvariant(c) switch
        {
            'O' => '0',
            'I' or 'L' => '1',
            char other => other,
        })];
        return code.Length == Length && code.All(c => Alphabet.Contains(c, StringComparison.Ordinal)) ? new string(code) : null;
    }
}
