using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading.Tasks;

namespace Leviathan.Patching.Tests;

/// <summary>Hands out the files of a folder the way GitHub does: a redirect first, then the file or the part asked for.</summary>
sealed class Server : IDisposable
{
    readonly HttpListener listener = new();
    readonly string folder;
    public readonly string Address;
    /// <summary>Breaks off this many answers halfway.</summary>
    public int BreakOff;
    /// <summary>Spoils a byte in this many answers.</summary>
    public int Damage;
    /// <summary>Refuses packs once this many bytes of them were sent.</summary>
    public long StopAfter = long.MaxValue;
    public long Sent;

    public Server(string folder)
    {
        this.folder = folder;
        using (var probe = new TcpListener(IPAddress.Loopback, 0))
        {
            probe.Start();
            Address = $"http://localhost:{((IPEndPoint)probe.LocalEndpoint).Port}/";
        }
        listener.Prefixes.Add(Address);
        listener.Start();
        Task.Run(async () =>
        {
            while (listener.IsListening)
                try { Answer(await listener.GetContextAsync()); }
                catch (Exception e) when (e is HttpListenerException or ObjectDisposedException or IOException) { }
        });
    }

    void Answer(HttpListenerContext c)
    {
        var name = c.Request.Url!.AbsolutePath.TrimStart('/');
        if (!name.StartsWith("stored/"))
        {
            c.Response.Redirect(Address + "stored/" + name);
            c.Response.Close();
            return;
        }
        var path = Path.Combine(folder, name["stored/".Length..]);
        var pack = path.EndsWith(".pack");
        if (!File.Exists(path) || pack && Sent >= StopAfter)
        {
            c.Response.StatusCode = File.Exists(path) ? 503 : 404;
            c.Response.Close();
            return;
        }
        var bytes = File.ReadAllBytes(path);
        if (c.Request.Headers["Range"] is { } range)
        {
            var ends = range["bytes=".Length..].Split('-');
            int first = int.Parse(ends[0]), last = int.Parse(ends[1]);
            c.Response.StatusCode = 206;
            c.Response.AddHeader("Content-Range", $"bytes {first}-{last}/{bytes.Length}");
            bytes = bytes[first..(last + 1)];
        }
        if (pack && Damage > 0)
        {
            Damage--;
            bytes[bytes.Length / 2] ^= 1;
        }
        c.Response.ContentLength64 = bytes.Length;
        var send = bytes.Length;
        if (pack && BreakOff > 0)
        {
            BreakOff--;
            send /= 2;
        }
        if (pack && Sent + send > StopAfter) send = (int)(StopAfter - Sent);
        c.Response.OutputStream.Write(bytes, 0, send);
        if (pack) Sent += send;
        if (send < bytes.Length) c.Response.Abort();
        else c.Response.Close();
    }

    public void Dispose() => listener.Close();
}
