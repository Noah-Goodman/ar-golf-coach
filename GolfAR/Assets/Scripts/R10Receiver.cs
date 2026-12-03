using System;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using ArGolfCoach.Visualization;
using UnityEngine;

// Connects to the R10 bridge (connector/) and forwards each shot to the visuals.
// Editor: reaches the bridge on this Mac directly. Quest: through `adb reverse`, which the bridge sets up.
public class R10Receiver : MonoBehaviour
{
    public string url = "ws://127.0.0.1:8765";
    public string Status { get; private set; } = "connecting"; // bridge / R10 state

    [Serializable] class StatusMsg { public string type, state, error; public bool ready; }

    CancellationTokenSource cts;
    static ClientWebSocket socket; // the open bridge connection, for SendShot

    // Sends a test shot (Unity's 1-6 keys) to the bridge so Chip coaches it.
    public static void SendShot(ShotData shot)
    {
        try
        {
            if (socket == null || socket.State != WebSocketState.Open) return;
            var bytes = Encoding.UTF8.GetBytes(JsonUtility.ToJson(shot));
            _ = socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
        }
        catch (Exception e) { Debug.LogWarning("[R10] Could not send test shot: " + e.Message); }
    }

    void OnEnable() { cts = new CancellationTokenSource(); _ = Run(cts.Token); }
    void OnDisable() => cts?.Cancel();

    async Task Run(CancellationToken token)
    {
        var buffer = new byte[16 * 1024];
        var message = new MemoryStream(); // bytes, so a UTF-8 character split across frames stays intact

        while (!token.IsCancellationRequested)
        {
            try
            {
                using var ws = new ClientWebSocket();
                await ws.ConnectAsync(new Uri(url), token);
                socket = ws;
                Debug.Log("[R10] Connected to bridge");

                while (ws.State == WebSocketState.Open)
                {
                    var result = await ws.ReceiveAsync(new ArraySegment<byte>(buffer), token);
                    if (result.MessageType == WebSocketMessageType.Close) break;
                    message.Write(buffer, 0, result.Count);
                    if (!result.EndOfMessage) continue;
                    Handle(Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length));
                    message.SetLength(0);
                }
            }
            catch (OperationCanceledException) { return; }
            catch (Exception e) { SetStatus("bridge offline (" + e.Message + ")"); }

            message.SetLength(0);
            try { await Task.Delay(2000, token); } catch { return; } // retry
        }
    }

    void Handle(string json)
    {
        if (json.Contains("\"type\":\"status\""))
        {
            var msg = JsonUtility.FromJson<StatusMsg>(json);
            SetStatus(msg.ready ? "R10 ready" : "R10 " + msg.state + (msg.error != null ? " (" + msg.error + ")" : ""));
            return;
        }
        if (json.Contains("\"type\":\"coach\""))
        {
            CoachAvatar.Receive(json); // Chip, the AI coach
            return;
        }
        // The bridge sends null for values the R10 didn't measure; JsonUtility needs plain values
        json = json.Replace("\"spinMeasured\":null", "\"spinMeasured\":false").Replace(":null", ":0");
        ShotEvents.PublishJson(json);
    }

    void SetStatus(string s)
    {
        if (s == Status) return;
        Status = s;
        Debug.Log("[R10] " + s);
    }
}
