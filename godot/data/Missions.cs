using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

public sealed record Launches(Kind Kind, double Every, int Most, int Paid);
public enum HullState { Whole, Open, Burning }
/// <summary>Time of day and weather. Only for show so far: the rules don't ask.</summary>
public enum Sky { Dawn, Noon, Sunset, Night, Storm, Overcast }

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
    public override bool Met(World world) => !world.Combat.Fighters.Any(f => f.Alive && !f.Left && f.Name == null && (f.Unknown || (f.Team == 1 && Wants(f.Kind))));
    public override int Worth(Kind[] spawned) => spawned.Where(Wants).Sum(k => k.Points());
}
/// <summary>The convoy's first truck has come this share of the way, or all that are left are home.</summary>
public sealed record Reach(double Share) : Goal
{
    public override bool Wants(Kind kind) => false;
    public override bool Met(World world) => world.Convoy is { } c && c.Front >= Share * c.Road.Length;
    public override int Worth(Kind[] spawned) => spawned.Sum(k => k.Points()); // time passing earns nothing, so it is no cheap way out
}
/// <summary>Every truck that is still alive reaches the end of the road. These enemies are the ones in the way.</summary>
public sealed record BringHome(params Kind[] InTheWay) : Goal
{
    public override bool Wants(Kind kind) => InTheWay.Contains(kind);
    public override bool Met(World world) => world.Convoy is { Trucks.Count: 0 };
    public override int Worth(Kind[] spawned) => spawned.Where(Wants).Sum(k => k.Points());
}
/// <summary>Several ways to win.</summary>
public sealed record AnyOf(params Goal[] Ways) : Goal
{
    public override bool Wants(Kind kind) => Ways.Any(w => w.Wants(kind));
    public override bool Met(World world) => Ways.Any(w => w.Met(world));
    public override int Worth(Kind[] spawned) => Ways.Min(w => w.Worth(spawned));
}

/// <summary>An enemy on the convoy's road. At: metres from the start, or from the first truck if it is Chasing.</summary>
public sealed record OnRoad(Kind Kind, double At, double Side = 0, bool Chasing = false);
/// <summary>An aircraft nobody has recognised yet, and how long after the stage begins it appears.</summary>
public sealed record Contact(Kind Kind, double After);
/// <summary>An enemy pilot with a name, who joins the last stage if the first took no longer than Within. Worth extra, and never needed.</summary>
public sealed record Rival(string Name, PilotType Style, double Within, string Radio);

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
    /// <summary>Jets of these kinds go for the convoy, not for the players.</summary>
    public Kind[] Raids { get; init; } = [];
    public OnRoad[] Road { get; init; } = [];
    public Contact[] Contacts { get; init; } = [];
    /// <summary>Everything in it that can be shot down for points.</summary>
    public Kind[] All => [.. Spawn, .. Road.Select(r => r.Kind), .. Contacts.Select(c => c.Kind)];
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
    public Sky Sky { get; init; } = Sky.Noon;
    public required double Par { get; init; } // seconds: finish by then for the whole time bonus
    /// <summary>The leviathan in it, if there is one.</summary>
    public (Design Is, double X, double Z, double Heading)? Boss { get; init; }
    /// <summary>Where the players begin. With a leviathan they begin behind it.</summary>
    public (Vec Pos, double Heading) Start { get; init; }
    /// <summary>Trucks to bring along a road.</summary>
    public (Road Road, int Trucks)? Convoy { get; init; }
    public Rival? Rival { get; init; }
    public required Stage[] Stages { get; init; }

    public const double TimeBonus = 2000, DeathCost = 500;
    /// <summary>Points on offer without chains, plus the whole time bonus. Where there are several ways to win, only the cheapest is expected.</summary>
    public double FairScore => TimeBonus + (Convoy?.Trucks ?? 0) * Rules.TruckWorth * 0.8 + Stages.Sum(s =>
        s.Goal.Worth(s.All) + s.All.Where(k => !s.Goal.Wants(k)).Sum(k => k.Points()) + (s.Launches is { } l ? l.Paid * l.Kind.Points() : 0));
    public Rank RankFor(double score) { double share = score / FairScore; return share >= 1.25 ? Rank.S : share >= 0.95 ? Rank.A : share >= 0.6 ? Rank.B : Rank.C; }

    public static readonly Mission FirstLight = new()
    {
        Id = "first-light", Name = "First Light", Region = Region.Snow, Sky = Sky.Dawn, Par = 150, Start = (new(9300, 1100, 9500), 0),
        Briefing = "Two trainee jets are testing our border in the White Reach. Send them home. Expect them to have friends.",
        Tip = "Turn to follow the arrow. When the diamond turns red, fire. Be quick with the trainees and someone better may come to see who you are.",
        Rival = new("FROST", Types.Frost, 45, "One more, white wings. That is FROST! He only comes for good pilots."),
        Stages =
        [
            new() { Title = "Shoot down the KITEs", Radio = "Two contacts ahead. Trainees, by the look of them.", Spawn = [Kind.Kite, Kind.Kite] },
            new() { Title = "Shoot down the ambush", Radio = "New contacts, very fast! They were waiting for us!", Spawn = [Kind.Bolt, Kind.Bolt, Kind.Jackal] },
        ],
    };

    public static readonly Mission MarketDay = new()
    {
        Id = "market-day", Name = "Market Day", Region = Region.Green, Sky = Sky.Noon, Par = 380,
        Briefing = "A town in the Heartland is leaving by road: ten trucks, ten kilometres, and the enemy knows. The drivers do what you tell them. Bring home as many as you can.",
        Tip = "Three orders for the trucks. RUN leaves cars behind. STOP makes falling bombs miss, because they are aimed ahead of moving trucks. HIDE sends them under the nearest trees, where nobody finds them.",
        Convoy = (Road.Market, 10),
        Stages =
        [
            new() { Title = "Keep the KITEs off the trucks", Radio = "Trainees, going for the trucks! Get them off the road!", Spawn = [Kind.Kite, Kind.Kite, Kind.Kite], Raids = [Kind.Kite], Goal = new AnyOf(new Destroy(), new Reach(0.4)) },
            new()
            {
                Title = "Stop the bombers", Radio = "Heavy ones coming, with fighters! When they drop, stop the trucks!", Spawn = [Kind.Ox, Kind.Ox, Kind.Jackal, Kind.Jackal],
                Contacts = [new(Kind.Airliner, 25), new(Kind.Ox, 45)], Goal = new AnyOf(new Destroy(Kind.Ox), new Reach(0.68)),
            },
            new()
            {
                Title = "Clear the road and get them home", Radio = "They've blocked the road ahead, and there are cars coming up behind! Don't let the trucks drive into it!",
                Spawn = [Kind.Bolt, Kind.Jackal], Road = [new(Kind.Car, 8300, 4), new(Kind.Car, 8330, -4), new(Kind.Car, 8420), new(Kind.Flak, 8360, 45), new(Kind.Flak, 8450, -50), new(Kind.Car, -1900, 3, true), new(Kind.Car, -1970, -3, true), new(Kind.Car, -2040, 0, true)],
                Goal = new BringHome(Kind.Car, Kind.Flak),
            },
        ],
    };

    public static readonly Mission Drover = new()
    {
        Id = "drover", Name = "The Drover", Region = Region.Autumn, Sky = Sky.Sunset, Par = 300, Boss = (Design.Drover, -10000, -9000, 0.524),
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

    /// <summary>In the order they are offered.</summary>
    public static readonly Mission[] All = [FirstLight, MarketDay, Drover];
}
