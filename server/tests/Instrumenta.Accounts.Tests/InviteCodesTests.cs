using Instrumenta.Accounts.Data;

namespace Instrumenta.Accounts.Tests;

public sealed class InviteCodesTests
{
    [Fact]
    public void ACode_SurvivesTheScreen_AndIsNeverAmbiguous()
    {
        string[] codes = [.. Enumerable.Range(0, 500).Select(_ => InviteCodes.Create())];
        Assert.Equal(codes.Length, codes.Distinct().Count());
        foreach (string code in codes)
        {
            Assert.Equal(InviteCodes.Length, code.Length);
            Assert.DoesNotContain(code, c => "ILOU".Contains(c, StringComparison.Ordinal));
            Assert.Equal(code, InviteCodes.Normalize(InviteCodes.Format(code)));
            Assert.Equal(code, InviteCodes.Normalize($" {InviteCodes.Format(code).ToLowerInvariant()} "));
        }
    }

    [Theory]
    [InlineData("4k9t tq2h", "4K9TTQ2H")]
    [InlineData("OIL0-1111", "01101111")]
    [InlineData("4K9T-TQ2", null)]
    [InlineData("4K9T-TQ2HX", null)]
    [InlineData("4K9T-TQ2U", null)]
    [InlineData("4K9T-TQ2é", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void TypedCodes_AreForgiving(string? typed, string? expected) => Assert.Equal(expected, InviteCodes.Normalize(typed));

    [Fact]
    public void ALongText_IsNotACode() => Assert.Null(InviteCodes.Normalize("4K9TTQ2H" + new string(' ', 1000)));
}
