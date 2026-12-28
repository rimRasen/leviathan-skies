using System.Collections.Generic;

namespace Leviathan.Sim;

/// <summary>Everything said on the radio, by key, so it can be translated, recorded or rewritten without touching the rules. A key that isn't here is shown as written.</summary>
public static class Lines
{
    private static readonly Dictionary<string, string> english = new()
    {
        ["ignited-inside"] = "The reactors are going up! Fire behind you! Full power, get out!",
        ["ignited"] = "The reactors are going up! Stay clear of the tunnel!",
        ["launch"] = "Fighter leaving the carrier!",
        ["doors-open"] = "Stern doors are opening! Line up behind it and fly straight through!",
        ["doors-shutting"] = "Doors are about to shut! Get out, or stay out!",
        ["inside"] = "You're inside! Stay in the middle, reactors are in the walls!",
        ["escaped"] = "You're out! I thought we'd lost you!",
        ["through"] = "Out of the bow! You flew right through it!",
        ["breaking"] = "Its back is breaking! It's coming down in two!",
        ["one-reactor"] = "One reactor down! One more in the other wall!",
        ["two-bays"] = "Two bays shut, two to go!",
        ["half-vents"] = "Half the vents are gone. Keep at it!",
        ["unknown"] = "Unknown aircraft, not answering. Get close and have a look before you shoot.",
        ["civilian"] = "It's an airliner, full of people! Hold your fire!",
        ["it-is-hostile"] = "That's a bomber! Take it down!",
        ["shot-civilian"] = "That was an airliner. What have you done?",
        ["bombs"] = "Bombs falling! Stop the trucks!",
        ["convoy-stop"] = "Stopping!",
        ["convoy-hide"] = "Going for the trees!",
        ["convoy-run"] = "We're moving, foot down!",
        ["truck-lost"] = "We lost a truck!",
        ["last-truck"] = "I'm the only one left out here!",
        ["first-home"] = "First truck is through! Keep them off the others!",
        ["convoy-all"] = "Every truck made it. Every single one!",
        ["convoy-some"] = "That's the last of them. The people in those trucks are alive because of you.",
        ["convoy-lost"] = "The road is quiet. There's nobody left down there.",
        ["rival-stays"] = "Job done, but he's still here. Finish it!",
        ["rival-down"] = "He's down! Nobody will believe this.",
        ["charge"] = "He's coming straight at you!",
        ["splash"] = "Splash one!",
        ["good-kill"] = "Good kill.",
        ["missile"] = "Missile on you, break!",
        ["hidden"] = "Good cover, they can't lock you in there.",
        ["cloud-run"] = "He's running for the clouds.",
        ["turning"] = "He's turning on you!",
        ["rook-back"] = "Rook's back with you.",
        ["rook-out"] = "I'm out! I'll be back.",
        ["rook-hit"] = "I'm hit!",
        ["rook-missile"] = "Missile away.",
        ["order-focus"] = "Copy, on your target.",
        ["order-free"] = "Copy, picking my own.",
        ["order-cover"] = "Copy, I've got your back.",
        ["missiles-free"] = "Missiles free.",
        ["guns-only"] = "Guns only, copy.",
    };
    public static string Text(string key) => english.GetValueOrDefault(key, key);
}
