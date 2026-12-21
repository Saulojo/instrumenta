using System;
using System.Globalization;
using System.IO;
using Instrumenta.Core.Components;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;

/// Reprodução da gravação com o mesmo laço do Replayer, despejando por passo o valor limpo e a medição
/// dos transmissores e a posição/abertura da FV-101.
static class ReplayDump
{
    static string H(double d) => BitConverter.DoubleToUInt64Bits(d).ToString("X16");
    public static void Run(string recording, string scenarioPath)
    {
        var inv = CultureInfo.InvariantCulture;
        var scenario = ScenarioLoader.Load(File.ReadAllText(scenarioPath));
        var lines = File.ReadAllLines(recording);
        int li = 0; ulong seed = 0;
        while (lines[li].StartsWith('#')) { if (lines[li].StartsWith("#noise_seed=")) seed = ulong.Parse(lines[li][12..], inv); li++; }
        string[] cols = lines[li++].Split(',');
        var io = new PlantIo(ScenarioPlant.Create(scenario, noiseSeed: seed));
        var plant = io.Plant;
        string[] tx = ["LT-101", "PT-101", "FT-101", "FT-102"];
        var comps = Array.ConvertAll(tx, plant.FindComponent);
        var fv = plant.FindComponent("FV-101");
        var coils = new bool[io.Image.CoilCount]; var holding = new ushort[io.Image.HoldingRegisterCount];
        IoSettings settings = io.Settings;
        void StepDump()
        {
            io.StepWithCommands(coils, holding, settings);
            long s = plant.Clock.StepCount;
            var sb = new System.Text.StringBuilder();
            sb.Append(s);
            foreach (var c in comps) sb.Append(',').Append(H(c.States[0])).Append(',').Append(H(c.Outputs["measurement"]));
            sb.Append(',').Append(H(fv.States[0])).Append(',').Append(H(fv.Outputs["opening"]));
            Console.WriteLine(sb.ToString());
        }
        for (; li < lines.Length; li++)
        {
            if (lines[li].Length == 0) continue;
            var f = lines[li].Split(',');
            long step = long.Parse(f[0], inv);
            while (plant.Clock.StepCount < step - 1) StepDump();
            int idx = 2;
            for (int i = 0; i < coils.Length; i++, idx++) coils[i] = f[idx] == "1";
            for (int i = 0; i < holding.Length; i++, idx++) holding[i] = ushort.Parse(f[idx], inv);
            settings = new IoSettings(Enum.Parse<AnalogFormat>(f[idx]), Enum.Parse<WordOrder>(f[idx + 1]), f[idx + 2] == "1", double.Parse(f[idx + 3], inv), f[idx + 4] == "1");
            idx += 5;
            for (int i = 0; i < plant.InputNames.Count; i++, idx++) plant.SetInput(i, double.Parse(f[idx], inv));
            StepDump();
        }
    }
}
