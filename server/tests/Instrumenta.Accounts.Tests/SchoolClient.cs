using System.Net;
using System.Net.Http.Json;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>Turmas pela API, como a página faz.</summary>
internal static class SchoolClient
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    public static readonly ActivityRequest Simple = new("Malha de nível", "caldeira", false, AnalogFormats.Counts27648, false, true, null, null, null);

    public static async Task<ClassDetails> CreateClassAsync(this HttpClient teacher, string name = "Turma A")
    {
        HttpResponseMessage response = await teacher.PostAsJsonAsync("/api/classes", new ClassRequest(name, "2026/2"), Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ClassDetails>(Cancel))!;
    }

    public static async Task<ClassDetails> ClassAsync(this HttpClient browser, Guid id) =>
        (await browser.GetFromJsonAsync<ClassDetails>($"/api/classes/{id}", Cancel))!;

    public static async Task JoinClassAsync(this HttpClient student, ClassDetails school)
    {
        HttpResponseMessage response = await student.PostAsJsonAsync("/api/invites/redeem", new RedeemCodeRequest(school.Code), Cancel);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new RedeemedCode(RedeemedKinds.Class, school.Id, school.Name), await response.Content.ReadFromJsonAsync<RedeemedCode>(Cancel));
    }

    public static async Task<Guid> CreateActivityAsync(this HttpClient teacher, Guid school, ActivityRequest? request = null)
    {
        HttpResponseMessage response = await teacher.PostAsJsonAsync($"/api/classes/{school}/activities", request ?? Simple, Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ClassDetails>(Cancel))!.Activities[0].Id;
    }

    public static Task<HttpResponseMessage> TryOpenAsync(this HttpClient student, Guid school, Guid activity) =>
        student.PostAsync($"/api/classes/{school}/activities/{activity}/open", null, Cancel);

    public static async Task<PlantSummary> OpenAsync(this HttpClient student, Guid school, Guid activity)
    {
        HttpResponseMessage response = await student.TryOpenAsync(school, activity);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync(Cancel));
        return (await response.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
    }

    public static async Task<Guid> IdAsync(this HttpClient browser) => (await AccountsFactory.SessionAsync(browser))!.Id;

    public static async Task AssertErrorAsync(this Task<HttpResponseMessage> request, HttpStatusCode status, string code)
    {
        HttpResponseMessage response = await request;
        Assert.Equal((status, code), (response.StatusCode, await AccountsFactory.ErrorAsync(response)));
    }

    public static PlantInstance Running(this AccountsFactory factory, Guid plant)
    {
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().TryGet(plant, out PlantInstance? instance));
        return instance;
    }

    public static async Task HibernateAsync(this HttpClient browser, Guid plant) =>
        (await browser.PostAsync($"/api/plants/{plant}/hibernate", null, Cancel)).EnsureSuccessStatusCode();
}
