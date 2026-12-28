using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

/// <summary>What the players tell the trucks. Bombs are aimed ahead of moving trucks, so a sudden stop makes them miss. Under trees nobody can find them. Running leaves chasers behind.</summary>
public enum ConvoyOrder { Run, Stop, Hide }

/// <summary>Drives along a road: a truck, or an armoured car hunting trucks.</summary>
public sealed class Ride
{
    public double At, Side, Speed, Top;
    /// <summary>The place under trees it is making for.</summary>
    public (double At, double Side)? Spot;
    /// <summary>How well trees hide it, 0..1.</summary>
    public double Cover;
    /// <summary>Waits where it is instead of hunting.</summary>
    public bool Parked;
    public bool Hidden => Cover > 0.6;
}

/// <summary>Trucks on a road that take orders. Losing some of them is part of the mission; losing all of them ends it.</summary>
public sealed class Convoy
{
    public const double TopSpeed = 30, Spacing = 55, CarSpeed = 38, CarReach = 480;
    private const double Pull = 7, Brakes = 13, FoundAt = 260; // m/s², m/s², and metres from which cars see through trees
    public readonly Road Road;
    /// <summary>Those still on the road, the first in front.</summary>
    public readonly List<Fighter> Trucks = [];
    public readonly int Size;
    public int Home;
    public ConvoyOrder Order;
    public int Lost => Size - Home - Trucks.Count;
    /// <summary>How far the first and the middle truck have come.</summary>
    public double Front => Trucks.Count > 0 ? Trucks.Max(t => t.Ride!.At) : Road.Length;
    public double Middle => Trucks.Count > 0 ? Trucks.Average(t => t.Ride!.At) : Road.Length;

    public Convoy(Road road, int size, Combat combat)
    {
        Road = road; Size = size;
        for (int i = 0; i < size; i++) Trucks.Add(Join(combat, Kind.Truck, 0, (size - i) * Spacing, 0, TopSpeed));
        foreach (var t in Trucks) t.Ride!.Speed = TopSpeed;
    }
    public Fighter Join(Combat combat, Kind kind, int team, double at, double side, double top)
    {
        var f = combat.Add(new Jet(Vec.Zero, 0, 0), team, kind);
        f.Ride = new() { At = at, Side = side, Top = top };
        Put(f); f.PrevPos = f.Jet.Pos;
        return f;
    }
    private void Put(Fighter f)
    {
        var r = f.Ride!; var (pos, way) = Road.Place(r.At, r.Side);
        f.Jet.Pos = pos + new Vec(0, 2, 0); f.Jet.Path = r.Speed < 0 ? way * -1 : way; f.Jet.Speed = Math.Abs(r.Speed);
        f.Jet.Rot = Quat.FromRotation(new Vec(0, -Math.Atan2(way.X, -way.Z), 0));
    }

    public void Tell(ConvoyOrder order)
    {
        Order = order;
        foreach (var t in Trucks) t.Ride!.Spot = null;
        if (order != ConvoyOrder.Hide) return;
        // Each takes the nearest free place.
        var free = Road.Woods.ToList();
        foreach (var t in Trucks.OrderByDescending(t => t.Ride!.At))
        {
            if (free.Count == 0) return;
            var spot = free.MinBy(w => Math.Abs(w.At - t.Ride!.At));
            free.Remove(spot); t.Ride!.Spot = spot;
        }
    }
    /// <summary>Metres the first truck would drive to be under trees.</summary>
    public double ToWoods => Trucks.Count == 0 || Road.Woods.Length == 0 ? double.PositiveInfinity : Road.Woods.Min(w => Math.Abs(w.At - Front));

    public void Step(double dt, Combat combat)
    {
        Trucks.RemoveAll(t => !t.Alive);
        Trucks.Sort((a, b) => b.Ride!.At.CompareTo(a.Ride!.At));
        for (int i = 0; i < Trucks.Count; i++)
        {
            var r = Trucks[i].Ride!; double want = 0, side = 0;
            if (Order == ConvoyOrder.Run) want = i > 0 && Math.Abs(Trucks[i - 1].Ride!.Side) < 6 && Trucks[i - 1].Ride!.At - r.At < Spacing * 0.6 ? Trucks[i - 1].Ride!.Speed * 0.6 : r.Top;
            else if (r.Spot is { } spot)
            {
                double off = spot.At - r.At; want = Math.Abs(off) < 1 ? 0 : Math.Sign(off) * Math.Min(r.Top, Math.Sqrt(2 * Brakes * 0.7 * Math.Abs(off)));
                side = Math.Abs(off) < 60 ? spot.Side : 0;
            }
            Drive(Trucks[i], want, side, dt);
            r.Cover = M.Clamp(r.Cover + (r.Spot is { } s && Math.Abs(s.At - r.At) < 4 && Math.Abs(s.Side - r.Side) < 4 ? dt / 1.5 : -dt), 0, 1);
        }
        foreach (var t in Trucks.Where(t => t.Ride!.At >= Road.Length - 1).ToList()) { Home++; Trucks.Remove(t); combat.Fighters.Remove(t); combat.Forget(t); combat.Events.Add(new GotHome(t)); }
        foreach (var f in combat.Fighters) if (f.Alive && f.Team == 1 && f.Ride is { } r)
        {
            // Cars hunt the nearest truck they can see, and stop to shoot.
            var prey = f.Ride.Parked ? null : Trucks.Where(t => Finds(f, t)).MinBy(t => Math.Abs(t.Ride!.At - r.At));
            double off = prey == null ? 0 : prey.Ride!.At - r.At;
            Drive(f, prey == null || Math.Abs(off) < CarReach * 0.6 ? 0 : Math.Sign(off) * r.Top, r.Side, dt);
        }
    }
    public static bool Finds(Fighter car, Fighter truck) => truck.Ride is not { Hidden: true } || (truck.Jet.Pos - car.Jet.Pos).Length < FoundAt;
    private void Drive(Fighter f, double want, double side, double dt)
    {
        var r = f.Ride!; f.PrevPos = f.Jet.Pos; f.PrevRot = f.Jet.Rot;
        double change = want - r.Speed, most = (Math.Abs(want) < Math.Abs(r.Speed) ? Brakes : Pull) * dt;
        r.Speed += M.Clamp(change, -most, most); r.At = M.Clamp(r.At + r.Speed * dt, 0, Road.Length);
        r.Side += M.Clamp(side - r.Side, -9 * dt, 9 * dt);
        Put(f);
    }
}
