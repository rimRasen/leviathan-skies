using System;
using System.IO;

if (args.Length != 6)
{
    Console.Error.WriteLine("Usage: Pack <game folder> <exe to start> <launcher.exe> <output folder> <version id> <version name>");
    return 2;
}
var made = Leviathan.Patching.Packer.Pack(args[0], args[1], args[2], args[3], args[4], args[5]);
Console.WriteLine($"{made.Files.Count} files, {new FileInfo(Path.Combine(args[3], made.Pack)).Length / 1e6:0.0} MB to download in full");
return 0;
