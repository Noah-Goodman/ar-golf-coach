using System;
using System.Collections.Concurrent;
using System.Text;
using ArGolfCoach.Visualization;
using TMPro;
using UnityEngine;
using UnityEngine.InputSystem;

// Chip, the AI golf coach. Shows and speaks the coach messages the bridge sends (connector/src/coach.js).
// Stands beside the ball, turns to face the player, moves his jaw while talking.
// Point the ray at him and hold the trigger to walk him somewhere easier to see (BallPlacer drives
// the ray); he keeps that spot relative to the ball when it is re-marked or re-aimed.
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
    static readonly Color RingColor = new Color(1f, 1f, 1f, 0.45f);
    static readonly Color RingHoverColor = new Color(1f, 1f, 1f, 0.95f);
    const float RingRadius = 0.35f;

    /// <summary>The coach in the scene, for BallPlacer's ray. Null until he is enabled.</summary>
    public static CoachAvatar Active { get; private set; }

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

    ChipSpeechRig rig;
    readonly float[] voiceSamples = new float[256];
    float mouthOpen;
    TextMeshPro bubble;
    AudioSource voice;
    CoachMessage last;
    float talkUntil, bubbleUntil;
    string cue = "", pendingReveal = "", bubbleMessage = "";
    Renderer[] bodyRenderers;
    LineRenderer ring;
    bool hover;
    float holdDistance;
    Vector3 grabOffset; // from his feet to the grabbed point, flat on the floor

    public bool IsHeld { get; private set; }

    void OnEnable() { Active = this; }
    void OnDisable()
    {
        if (Active == this) Active = null;
        IsHeld = false;
    }

    void Start()
    {
        var prefab = Resources.Load<GameObject>("Coach/Chip");
        rig = Instantiate(prefab, transform, false).GetComponent<ChipSpeechRig>();
        rig.transform.localScale = Vector3.one * (height / 1.83f);
        bodyRenderers = rig.GetComponentsInChildren<Renderer>();
        ring = VizUtil.CreateLine("Move Ring", transform, VizUtil.DefaultLineMaterial, RingColor, 0.012f);

        voice = gameObject.AddComponent<AudioSource>();
        voice.spatialBlend = 0.5f; // partly from Chip, loud enough anywhere
        voice.minDistance = 4f;

        bubble = VizUtil.CreateLabel("Speech", transform, VizColors.Text, 0.22f); // same readable size as the other labels
        bubble.transform.localPosition = new Vector3(0f, height + 0.02f, 0f);
        bubble.rectTransform.pivot = new Vector2(0.5f, 0f); // grows upward
        bubble.rectTransform.sizeDelta = new Vector2(3f, 2f);
        bubble.alignment = TextAlignmentOptions.Bottom;
        bubble.textWrappingMode = TextWrappingModes.Normal;

        Say(new CoachMessage { mood = "cheer", message = "Chip here, your swing coach. Hit one whenever you're ready." });
    }

    void Update()
    {
        while (inbox.TryDequeue(out CoachMessage msg)) Say(msg);

        bool replay = OVRInput.GetDown(OVRInput.Button.Three) || (Keyboard.current != null && Keyboard.current.rKey.wasPressedThisFrame);
        if (replay && last != null) Say(last);

        FollowBallAndFacePlayer();
        DrawRing();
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
        if (voice.clip != null)
        {
            var previous = voice.clip;
            voice.clip = null;
            Destroy(previous);
        }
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

    /// <summary>How far along the ray it meets his body, if it does.</summary>
    public bool Raycast(Ray ray, float maxDistance, out Vector3 point, out float distance)
    {
        point = Vector3.zero;
        distance = 0f;
        if (bodyRenderers == null || bodyRenderers.Length == 0) return false;
        Bounds body = bodyRenderers[0].bounds;
        foreach (var r in bodyRenderers) body.Encapsulate(r.bounds);
        if (!body.IntersectRay(ray, out distance) || distance > maxDistance) return false;
        point = ray.GetPoint(distance);
        return true;
    }

    public void SetHover(bool on) { hover = on; }

    public void BeginDrag(Ray ray, Vector3 point)
    {
        IsHeld = true;
        holdDistance = Vector3.Distance(ray.origin, point);
        grabOffset = Vector3.ProjectOnPlane(point - transform.position, Vector3.up);
    }

    /// <summary>Slides him across the floor so the grabbed spot stays on the ray. Returns that spot.</summary>
    public Vector3 Drag(Ray ray)
    {
        Vector3 grab = ray.GetPoint(holdDistance);
        Vector3 feet = grab - grabOffset;
        feet.y = transform.position.y;
        transform.position = feet;
        if (ballAnchor != null) offsetFromBall = Quaternion.Inverse(ballAnchor.rotation) * (feet - ballAnchor.position);
        return grab;
    }

    public void EndDrag() { IsHeld = false; }

    // A ring at his feet while the ray is on him, so he reads as something to grab.
    void DrawRing()
    {
        if (!hover && !IsHeld) { ring.positionCount = 0; return; }
        VizUtil.SetColor(ring, IsHeld ? RingHoverColor : RingColor);
        VizUtil.SetCircle(ring, transform.position + Vector3.up * 0.005f, Quaternion.identity, RingRadius, 40);
    }

    void Animate()
    {
        float target = 0f;
        if (voice.isPlaying)
        {
            voice.GetOutputData(voiceSamples, 0);
            float power = 0f;
            foreach (float sample in voiceSamples) power += sample * sample;
            target = Mathf.Clamp01(5f * Mathf.Sqrt(power / voiceSamples.Length));
        }
        else if (voice.clip == null && Time.time < talkUntil)
        {
            target = 0.45f + 0.4f * Mathf.Sin(Time.time * 20f);
        }

        mouthOpen = Mathf.MoveTowards(mouthOpen, target, Time.deltaTime * 12f);
        rig.SetMouthOpen(mouthOpen);
    }

    static string Bubble(string text) => "<mark=#000000B8 padding=\"30,30,12,12\">" + text + "</mark>";

    // The bridge sends 16-bit WAV from macOS `say`; the rate and channels come from its header (24 kHz mono if there is none).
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
