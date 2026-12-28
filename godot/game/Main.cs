using System;
using System.Linq;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

public partial class Main : Node3D
{
    private Heavens heavens = null!; private Ground ground = null!; private Camera3D camera = null!;
    private Vec eye = new(-14000, 2400, -5500); private int frames;
    public override void _Ready()
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Pictures.Make(); GD.Print($"pictures {clock.Elapsed.TotalSeconds:0.00}");
        var look = Look.Dawn; var land = new LandMap(look); GD.Print($"land {clock.Elapsed.TotalSeconds:0.00} differs {land.Check(-16000, -15000):0.000} {land.Check(0, 0):0.000}");
        AddChild(heavens = new(look)); AddChild(ground = new(land));
        AddChild(camera = new() { Near = 1, Far = 60000, Fov = 60 });
    }
    public override void _Process(double delta)
    {
        Space.Follow(eye); camera.Position = Space.At(eye); camera.LookAt(camera.Position + new Vector3(0.5f, -0.12f, -0.8f));
        ground.Update(eye, 40); heavens.Update(camera.Position);
        if (ground.Pending == 0 && ++frames == 12) { GetViewport().GetTexture().GetImage().SavePng("/tmp/shot.png"); GetTree().Quit(); }
    }
}
