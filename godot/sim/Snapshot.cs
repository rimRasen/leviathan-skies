using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.CompilerServices;

namespace Leviathan.Sim;

/// <summary>
/// A copy of a whole battle, down to the dice, that carries on exactly as the original would. For going back to a checkpoint,
/// and for the host of a co-op flight to bring a friend up to date.
/// It copies every field it finds, so new state is never forgotten. Plain data that never changes (missions, designs, types) is shared.
/// </summary>
public static class Snapshot
{
    private static readonly Dictionary<Type, FieldInfo[]> fields = [];

    public static World Copy(World world) => (World)Copy(world, new(ReferenceEqualityComparer.Instance))!;

    private static bool Shared(Type t) => t.IsPrimitive || t.IsEnum || t == typeof(string) || typeof(Delegate).IsAssignableFrom(t) || typeof(Type).IsAssignableFrom(t)
        || t == typeof(Mission) || t == typeof(Stage) || t == typeof(Design) || t == typeof(Arm) || t == typeof(Level) || t == typeof(PlayerJet) || t == typeof(PilotType) || t == typeof(Road) || t == typeof(FlightTuning) || t == typeof(AssistTuning) || typeof(Goal).IsAssignableFrom(t)
        || (t.Namespace?.StartsWith("System") == true && t.Name.Contains("Comparer"));

    private static object? Copy(object? from, Dictionary<object, object> done)
    {
        if (from == null || Shared(from.GetType())) return from;
        var type = from.GetType();
        if (!type.IsValueType && done.TryGetValue(from, out var made)) return made;
        if (from is Array list)
        {
            var copy = (Array)list.Clone(); done[from] = copy;
            if (!type.GetElementType()!.IsPrimitive) for (int i = 0; i < copy.Length; i++) copy.SetValue(Copy(copy.GetValue(i), done), i);
            return copy;
        }
        object to = RuntimeHelpers.GetUninitializedObject(type);
        if (!type.IsValueType) done[from] = to;
        foreach (var f in FieldsOf(type)) f.SetValue(to, Copy(f.GetValue(from), done));
        return to;
    }
    private static FieldInfo[] FieldsOf(Type type)
    {
        lock (fields)
        {
            if (fields.TryGetValue(type, out var known)) return known;
            var all = new List<FieldInfo>();
            for (var t = type; t != null && t != typeof(object); t = t.BaseType) all.AddRange(t.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly));
            return fields[type] = [.. all];
        }
    }
}
