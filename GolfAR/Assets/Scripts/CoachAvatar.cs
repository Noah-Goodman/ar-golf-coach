using System;
using System.Collections.Concurrent;
using System.Text;
using ArGolfCoach.Visualization;
using TMPro;
using UnityEngine;
using UnityEngine.InputSystem;

// Chip, the AI golf coach. Shows and speaks the coach messages the bridge sends (connector/src/coach.js).
// Stands beside the ball, turns to face the player, flaps his mouth while talking and waves on great shots.
// Adds itself to the scene at Play. Replay the last tip: X on the left controller, or R in the editor.
public class CoachAvatar : MonoBehaviour
{
    public Transform ballAnchor;                                    // stands beside the ball; stays put if empty
    public Vector3 offsetFromBall = new Vector3(1.8f, 0f, -0.8f);   // ball space: across the ball from the golfer, a little behind it
    public float height = 1.1f;                                     // meters
    public float bubbleSeconds = 8f;                                // how long the text stays after he finishes talking

    [Serializable]
    public class CoachMessage
    {
        public int shotId;
        public string mood, message, cue, evidence, focus, feedbackType, audio;
        public bool askSelfAssess;
    }

    static readonly ConcurrentQueue<CoachMessage> inbox = new ConcurrentQueue<CoachMessage>();

    // Adds Chip to any scene that doesn't already have him, standing beside the BallAnchor.
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void AddToScene()
    {
        if (FindAnyObjectByType<CoachAvatar>() != null) return;
        var coach = new GameObject("Coach").AddComponent<CoachAvatar>();
        coach.ballAnchor = GameObject.Find("BallAnchor")?.transform;
    }

    // Called by R10Receiver for every "coach" message. Safe from any thread.
    public static void Receive(string json)
    {
        var msg = JsonUtility.FromJson<CoachMessage>(json);
        if (msg != null) inbox.Enqueue(msg);
    }

    SpriteRenderer body;
    TextMeshPro bubble;
    AudioSource voice;
    Sprite idle, talk, cheer, cheerTalk;
    CoachMessage last;
    float talkUntil, bubbleUntil, hopUntil;
    bool cheering;
    string cue = "", pendingReveal = "", bubbleMessage = "";

    void Start()
    {
        idle = LoadSprite("chip_idle");
        talk = LoadSprite("chip_talk");
        cheer = LoadSprite("chip_cheer");
        cheerTalk = LoadSprite("chip_cheer_talk");

        var chip = new GameObject("Chip");
        chip.transform.SetParent(transform, false);
        body = chip.AddComponent<SpriteRenderer>();
        body.sprite = idle;

        voice = gameObject.AddComponent<AudioSource>();
        voice.spatialBlend = 0.5f; // partly from Chip, loud enough anywhere
        voice.minDistance = 4f;

        bubble = VizUtil.CreateLabel("Speech", transform, VizColors.Text, 0.22f); // same readable size as the other labels
        bubble.transform.localPosition = new Vector3(0f, height + 0.02f, 0f);
        bubble.rectTransform.pivot = new Vector2(0.5f, 0f); // grows upward
        bubble.rectTransform.sizeDelta = new Vector2(3f, 2f);
        bubble.alignment = TextAlignmentOptions.Bottom;
        bubble.textWrappingMode = TextWrappingModes.Normal;

        Say(new CoachMessage { mood = "cheer", message = "Chip here, your swing coach! Hit one whenever you're ready, old sport." });
    }

    void Update()
    {
        while (inbox.TryDequeue(out CoachMessage msg)) Say(msg);

        bool replay = OVRInput.GetDown(OVRInput.Button.Three) || (Keyboard.current != null && Keyboard.current.rKey.wasPressedThisFrame);
        if (replay && last != null) Say(last);

        FollowBallAndFacePlayer();
        Animate();
        if (pendingReveal != "" && Time.time > talkUntil + 2f)
        {
            bubble.text = Bubble(bubbleMessage + pendingReveal);
            pendingReveal = "";
        }
        if (Time.time > bubbleUntil) bubble.text = cue == "" ? "" : Bubble("<color=#C8E25C>Next swing: " + cue + "</color>");
    }

    void Say(CoachMessage msg)
    {
        if (msg.mood == "thinking" && string.IsNullOrEmpty(msg.message))
        {
            bubble.text = Bubble("<i>Hmm, let me look at that one...</i>");
            bubbleUntil = Time.time + 30f;
            return;
        }

        last = msg;
        if (!string.IsNullOrEmpty(msg.cue)) cue = msg.cue;
        // The numbers behind the advice; held back until he finishes when he asks the golfer to guess first.
        string evidence = string.IsNullOrEmpty(msg.evidence) ? "" : "\n<size=70%><color=#A9BDB2>" + msg.evidence + "</color></size>";
        pendingReveal = msg.askSelfAssess ? evidence : "";
        string text = msg.message + (msg.askSelfAssess ? "" : evidence);
        if (!string.IsNullOrEmpty(msg.cue)) text += "\n<size=75%><color=#C8E25C>Next swing: " + msg.cue + "</color></size>";
        bubble.text = Bubble(text);
        bubbleMessage = text;

        float talkSeconds = msg.message.Split(' ').Length * 0.3f; // reading pace when there is no voice
        voice.Stop();
        if (!string.IsNullOrEmpty(msg.audio))
        {
            try
            {
                voice.clip = WavToClip(Convert.FromBase64String(msg.audio));
                voice.Play();
                talkSeconds = voice.clip.length;
            }
            catch (Exception e) { Debug.LogWarning("[Coach] Could not play voice: " + e.Message); }
        }

        talkUntil = Time.time + talkSeconds;
        bubbleUntil = talkUntil + bubbleSeconds;
        cheering = msg.mood == "cheer";
        if (cheering) hopUntil = Time.time + 1.2f;
    }

    void FollowBallAndFacePlayer()
    {
        if (ballAnchor != null)
        {
            transform.position = ballAnchor.position + ballAnchor.rotation * offsetFromBall;
        }

        Camera cam = Camera.main;
        if (cam == null) return;
        Vector3 away = transform.position - cam.transform.position;
        away.y = 0f;
        if (away.sqrMagnitude > 1e-4f) transform.rotation = Quaternion.LookRotation(away, Vector3.up);
    }

    void Animate()
    {
        float t = Time.time;
        bool talking = t < talkUntil;
        bool mouthOpen = talking && Mathf.Sin(t * 20f) > -0.2f;
        bool waving = cheering && talking;
        body.sprite = waving ? (mouthOpen ? cheerTalk : cheer) : (mouthOpen ? talk : idle);

        float hop = t < hopUntil ? Mathf.Abs(Mathf.Sin(t * 10f)) * 0.08f : 0f;
        body.transform.localPosition = new Vector3(0f, hop + Mathf.Sin(t * 2f) * 0.008f, 0f);
        body.transform.localScale = new Vector3(1f, 1f + Mathf.Sin(t * 2f) * 0.01f, 1f); // breathing
    }

    static string Bubble(string text) => "<mark=#000000B8 padding=\"30,30,12,12\">" + text + "</mark>";

    Sprite LoadSprite(string name)
    {
        var tex = Resources.Load<Texture2D>("Coach/" + name);
        if (tex == null) { Debug.LogError("[Coach] Missing Resources/Coach/" + name + ".png"); return null; }
        // Pivot at his feet; pixels-per-unit chosen so he is `height` meters tall.
        return Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height), new Vector2(0.5f, 0.045f), tex.height / height);
    }

    // Gemini TTS returns 16-bit mono WAV at 24 kHz (raw PCM if the header is missing).
    static AudioClip WavToClip(byte[] b)
    {
        int rate = 24000, channels = 1, start = 0, length = b.Length;
        if (b.Length > 12 && Encoding.ASCII.GetString(b, 0, 4) == "RIFF")
        {
            for (int i = 12; i + 8 <= b.Length;)
            {
                string id = Encoding.ASCII.GetString(b, i, 4);
                int size = BitConverter.ToInt32(b, i + 4);
                if (id == "fmt ")
                {
                    channels = BitConverter.ToInt16(b, i + 10);
                    rate = BitConverter.ToInt32(b, i + 12);
                }
                if (id == "data")
                {
                    start = i + 8;
                    length = size > 0 && size <= b.Length - start ? size : b.Length - start;
                    break;
                }
                if (size < 0) break;
                i += 8 + size + (size & 1);
            }
        }

        var samples = new float[length / 2];
        for (int k = 0; k < samples.Length; k++) samples[k] = BitConverter.ToInt16(b, start + k * 2) / 32768f;
        var clip = AudioClip.Create("Chip voice", samples.Length / channels, channels, rate, false);
        clip.SetData(samples, 0);
        return clip;
    }
}
