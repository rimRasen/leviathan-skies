using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

public sealed record Launches(Kind Kind, double Every, int Most, int Paid);
public enum HullState { Whole, Open, Burning }

/// <summary>What a stage asks for. Small pieces that combine, so that a leviathan is only one kind of mission. More kinds are added here as missions need them.</summary>
public abstract record Goal
{
    /// <summary>Is this enemy one of the targets?</summary>
    public abstract bool Wants(Kind kind);
    public abstract bool Met(World world);
    /// <summary>Points for the targets among these, taking the cheapest way where there is a choice.</summary>
    public abstract int Worth(Kind[] spawned);
}
/// <summary>Every enemy of these kinds. None named: every enemy.</summary>
public sealed record Destroy(params Kind[] Kinds) : Goal
{
    public override bool Wants(Kind kind) => Kinds.Length == 0 || Kinds.Contains(kind);
    public override bool Met(World world) => !world.Enemies.Any(f => !f.Left && Wants(f.Kind));
    public override int Worth(Kind[] spawned) => spawned.Where(Wants).Sum(k => k.Points());
}
/// <summary>Several ways to win.</summary>
public sealed record AnyOf(params Goal[] Ways) : Goal
{
    public override bool Wants(Kind kind) => Ways.Any(w => w.Wants(kind));
    public override bool Met(World world) => Ways.Any(w => w.Met(world));
    public override int Worth(Kind[] spawned) => Ways.Min(w => w.Worth(spawned));
}

public sealed record Stage
{
    public required string Title { get; init; } // shown on screen
    public string? Radio { get; init; }
    public required Kind[] Spawn { get; init; }
    public Goal Goal { get; init; } = new Destroy();
    /// <summary>The living bays each send out a fighter this often, up to Most in the air. Only the first Paid are worth points.</summary>
    public Launches? Launches { get; init; }
    /// <summary>Open: its doors open on straight legs. Burning: it is beaten, and falls when this stage ends.</summary>
    public HullState Hull { get; init; }
    /// <summary>The stage ends after this long, whoever is left. 0: no limit.</summary>
    public double Seconds { get; init; }
}
public enum Rank { C, B, A, S }

public sealed record Mission
{
    public required string Id { get; init; }
    public required string Name { get; init; }
    public required string Briefing { get; init; }
    public required string Tip { get; init; }
    public required Region Region { get; init; }
    public required double Par { get; init; } // seconds: finish by then for the whole time bonus
    /// <summary>The leviathan in it, if there is one.</summary>
    public (Design Is, double X, double Z, double Heading)? Boss { get; init; }
    /// <summary>Where the players begin. With a leviathan they begin behind it.</summary>
    public (Vec Pos, double Heading) Start { get; init; }
    public required Stage[] Stages { get; init; }

    public const double TimeBonus = 2000, DeathCost = 500;
    /// <summary>Points on offer without chains, plus the whole time bonus. Where there are several ways to win, only the cheapest is expected.</summary>
    public double FairScore => TimeBonus + Stages.Sum(s =>
        s.Goal.Worth(s.Spawn) + s.Spawn.Where(k => !s.Goal.Wants(k)).Sum(k => k.Points()) + (s.Launches is { } l ? l.Paid * l.Kind.Points() : 0));
    public Rank RankFor(double score) { double share = score / FairScore; return share >= 1.25 ? Rank.S : share >= 0.95 ? Rank.A : share >= 0.6 ? Rank.B : Rank.C; }

    public static readonly Mission Drover = new()
    {
        Id = "drover", Name = "The Drover", Region = Region.Autumn, Par = 300, Boss = (Design.Drover, -10000, -9000, 0.524),
        Briefing = "DROVER is a carrier over a kilometre long, and it is launching fighters over Emberwood. Shut its bays, then break what keeps it flying: go in through the stern, or work from the outside.",
        Tip = "The stern doors only open while it flies straight. Line up from far behind, slow down to about 900 km/h and stay in the middle. When the reactors go, fire follows you through the tunnel: go to full power.",
        Stages =
        [
            new()
            {
                Title = "Destroy the launch bays", Radio = "Look at the size of it! Four bays, two on each side. Shut them before it empties its hangars!",
                Spawn = [Kind.Bay, Kind.Bay, Kind.Bay, Kind.Bay, Kind.Turret, Kind.Turret, Kind.Turret, Kind.Turret], Goal = new Destroy(Kind.Bay), Launches = new(Kind.Jackal, 40, 4, 4),
            },
            new()
            {
                Title = "Destroy both reactors or all six vents", Radio = "Bays are shut! Two ways to finish it: fly in through the stern, or burn the vents on its back.",
                Spawn = [Kind.Reactor, Kind.Reactor, Kind.Vent, Kind.Vent, Kind.Vent, Kind.Vent, Kind.Vent, Kind.Vent], Goal = new AnyOf(new Destroy(Kind.Reactor), new Destroy(Kind.Vent)), Hull = HullState.Open,
            },
            new() { Title = "Bonus: catch the officer's jet", Radio = "It's burning! Get clear before it falls! Someone important is running from the bow. Your choice!", Spawn = [Kind.Courier], Hull = HullState.Burning, Seconds = 60 },
        ],
    };
}
