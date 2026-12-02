using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

namespace ArGolfCoach.Visualization
{
    /// <summary>Shared colors and small helpers for building the visuals at runtime,
    /// so the scene needs no prefabs to get started.</summary>
    public static class VizColors
    {
        // Blue and orange stay distinguishable for color-blind players. Text labels always back them up.
        public static readonly Color Path = Hex("5FA8D3");
        public static readonly Color Face = Hex("E8875A");
        public static readonly Color Flight = Hex("C8E25C");
        public static readonly Color Target = new Color(0.95f, 0.94f, 0.90f, 0.7f);
        public static readonly Color Shadow = new Color(0f, 0f, 0f, 0.35f);
        public static readonly Color History = new Color(1f, 1f, 1f, 0.25f);
        public static readonly Color Text = Hex("F3F0E6");
        public static readonly Color TextMuted = Hex("A9BDB2");
        public static readonly Color Panel = new Color(0.07f, 0.15f, 0.12f, 0.88f);
        public static readonly Color Good = Hex("C8E25C");
        public static readonly Color Miss = Hex("E8875A");

        // Stat tiles
        public static readonly Color StatTile = new Color(0.13f, 0.13f, 0.13f, 0.94f);
        public static readonly Color StatTileHover = new Color(0.24f, 0.24f, 0.24f, 0.96f);
        public static readonly Color StatTileBorder = new Color(1f, 1f, 1f, 0.14f);
        public static readonly Color StatTileHoverBorder = new Color(1f, 1f, 1f, 0.85f);
        public static readonly Color StatLabel = Hex("EE7B30");
        public static readonly Color StatChange = Hex("9A9A9A");
        public static readonly Color Check = Hex("2FA84F");
        public static readonly Color Warning = Hex("FF4D4D");

        public static Color Hex(string hex)
        {
            Color c;
            return ColorUtility.TryParseHtmlString("#" + hex, out c) ? c : Color.magenta;
        }

        public static string ToHex(Color c) { return "#" + ColorUtility.ToHtmlStringRGB(c); }

        public static Color WithAlpha(Color c, float a) { c.a = a; return c; }
    }

    public static class VizUtil
    {
        static Material fallbackLineMaterial;

        /// <summary>A vertex-colored unlit material for LineRenderers when none is assigned.
        /// For the Quest build, assign a material using "Universal Render Pipeline/Particles/Unlit"
        /// (Surface Type: Transparent) in the inspector so the shader is guaranteed to ship.</summary>
        public static Material DefaultLineMaterial
        {
            get
            {
                if (fallbackLineMaterial != null) return fallbackLineMaterial;
                string[] candidates =
                {
                    "Universal Render Pipeline/Particles/Unlit",
                    "Sprites/Default",
                    "Legacy Shaders/Particles/Alpha Blended Premultiply"
                };
                foreach (string name in candidates)
                {
                    Shader shader = Shader.Find(name);
                    if (shader == null) continue;
                    fallbackLineMaterial = new Material(shader);
                    fallbackLineMaterial.name = "ShotViz Line (runtime)";
                    if (name.StartsWith("Universal"))
                    {
                        // Transparent + vertex colors, so LineRenderer colors and alpha show up.
                        fallbackLineMaterial.SetFloat("_Surface", 1f);
                        fallbackLineMaterial.SetFloat("_Blend", 0f);
                        fallbackLineMaterial.SetFloat("_ColorMode", 0f);
                        fallbackLineMaterial.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                        fallbackLineMaterial.SetInt("_SrcBlend", (int)BlendMode.SrcAlpha);
                        fallbackLineMaterial.SetInt("_DstBlend", (int)BlendMode.OneMinusSrcAlpha);
                        fallbackLineMaterial.SetInt("_ZWrite", 0);
                        fallbackLineMaterial.renderQueue = (int)RenderQueue.Transparent;
                    }
                    return fallbackLineMaterial;
                }
                Debug.LogWarning("[ShotViz] No line shader found. Assign a Line Material in the inspector.");
                return null;
            }
        }

        public static LineRenderer CreateLine(string name, Transform parent, Material material, Color color, float width)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var lr = go.AddComponent<LineRenderer>();
            lr.useWorldSpace = true;
            lr.material = material != null ? material : DefaultLineMaterial;
            lr.startColor = color;
            lr.endColor = color;
            lr.startWidth = width;
            lr.endWidth = width;
            lr.numCapVertices = 4;
            lr.numCornerVertices = 2;
            lr.shadowCastingMode = ShadowCastingMode.Off;
            lr.receiveShadows = false;
            lr.positionCount = 0;
            return lr;
        }

        public static void SetColor(LineRenderer lr, Color color)
        {
            if (lr == null) return;
            lr.startColor = color;
            lr.endColor = color;
        }

        /// <summary>A flat circle on the ground (XZ plane) around center.</summary>
        public static void SetCircle(LineRenderer lr, Vector3 center, Quaternion rotation, float radius, int segments = 48)
        {
            lr.loop = true;
            lr.positionCount = segments;
            for (int i = 0; i < segments; i++)
            {
                float a = i * Mathf.PI * 2f / segments;
                lr.SetPosition(i, center + rotation * new Vector3(Mathf.Cos(a) * radius, 0f, Mathf.Sin(a) * radius));
            }
        }

        /// <summary>World-space text that turns to face the player and keeps a readable size.</summary>
        public static TextMeshPro CreateLabel(string name, Transform parent, Color color, float sizePerMeter = 0.2f, TMP_FontAsset font = null)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var tmp = go.AddComponent<TextMeshPro>();
            if (font != null) tmp.font = font;
            tmp.fontSize = 1f; // about 0.1 m per line at scale 1; Billboard scales it with distance
            tmp.color = color;
            tmp.alignment = TextAlignmentOptions.Center;
            tmp.overflowMode = TextOverflowModes.Overflow;
            tmp.richText = true;
            tmp.rectTransform.sizeDelta = new Vector2(6f, 1.5f);
            var bb = go.AddComponent<Billboard>();
            bb.sizePerMeter = sizePerMeter;
            return tmp;
        }

        public static void SetPositions(LineRenderer lr, List<Vector3> worldPoints)
        {
            lr.positionCount = worldPoints.Count;
            for (int i = 0; i < worldPoints.Count; i++) lr.SetPosition(i, worldPoints[i]);
        }

        public static void DestroySafe(Object o)
        {
            if (o == null) return;
            if (Application.isPlaying) Object.Destroy(o);
            else Object.DestroyImmediate(o);
        }

        // Texture pixels per canvas pixel in the generated UI sprites.
        const float SpriteDetail = 2f;
        static readonly Dictionary<string, Sprite> roundedSprites = new Dictionary<string, Sprite>();
        static Sprite checkSprite;

        /// <summary>Gives a UI Image rounded corners: filled, or only an outline this many canvas
        /// pixels wide. The radius is in canvas pixels too. The sprite is generated, so no asset is needed.</summary>
        public static void MakeRounded(Image image, float radius, float outline = 0f)
        {
            image.sprite = RoundedSprite(radius, outline);
            image.type = Image.Type.Sliced;
            image.fillCenter = true;
            image.pixelsPerUnitMultiplier = SpriteDetail;
        }

        static Sprite RoundedSprite(float radius, float outline)
        {
            string key = radius + "/" + outline;
            if (roundedSprites.TryGetValue(key, out Sprite cached) && cached != null) return cached;

            float r = radius * SpriteDetail, line = outline * SpriteDetail;
            int corner = Mathf.CeilToInt(r);
            int size = corner * 2 + 2; // four corners plus a 2-pixel middle that stretches
            float half = size * 0.5f;
            var pixels = new Color32[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    // Signed distance to the rounded edge, negative inside.
                    float qx = Mathf.Abs(x + 0.5f - half) - (half - r);
                    float qy = Mathf.Abs(y + 0.5f - half) - (half - r);
                    float d = new Vector2(Mathf.Max(qx, 0f), Mathf.Max(qy, 0f)).magnitude + Mathf.Min(Mathf.Max(qx, qy), 0f) - r;
                    float a = Mathf.Clamp01(0.5f - d);
                    if (line > 0f) a *= Mathf.Clamp01(d + line + 0.5f);
                    pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(a * 255f));
                }
            }
            Sprite sprite = SpriteFrom(pixels, size, "Rounded " + key, new Vector4(corner, corner, corner, corner));
            roundedSprites[key] = sprite;
            return sprite;
        }

        /// <summary>A white checkmark for UI Images (set preserveAspect).</summary>
        public static Sprite CheckSprite
        {
            get
            {
                if (checkSprite != null) return checkSprite;
                const int size = 64;
                Vector2 a = new Vector2(0.20f, 0.52f) * size, b = new Vector2(0.42f, 0.30f) * size, c = new Vector2(0.80f, 0.72f) * size;
                float halfStroke = size * 0.065f;
                var pixels = new Color32[size * size];
                for (int y = 0; y < size; y++)
                {
                    for (int x = 0; x < size; x++)
                    {
                        var p = new Vector2(x + 0.5f, y + 0.5f);
                        float d = Mathf.Min(SegmentDistance(p, a, b), SegmentDistance(p, b, c)) - halfStroke;
                        pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(Mathf.Clamp01(0.5f - d) * 255f));
                    }
                }
                checkSprite = SpriteFrom(pixels, size, "Check", Vector4.zero);
                return checkSprite;
            }
        }

        static float SegmentDistance(Vector2 p, Vector2 a, Vector2 b)
        {
            Vector2 ab = b - a;
            float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / ab.sqrMagnitude);
            return Vector2.Distance(p, a + ab * t);
        }

        static Sprite SpriteFrom(Color32[] pixels, int size, string name, Vector4 border)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.name = name;
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.SetPixels32(pixels);
            tex.Apply(false, true);
            return Sprite.Create(tex, new Rect(0f, 0f, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, border);
        }
    }

    /// <summary>Turns a label toward the camera and (optionally) scales it so it stays the
    /// same apparent size whether it is 1 m or 200 m away.</summary>
    public class Billboard : MonoBehaviour
    {
        public bool keepReadableSize = true;
        [Tooltip("Scale gained per meter of distance. 0.2 gives text about 1.2 degrees tall.")]
        public float sizePerMeter = 0.2f;
        public float minScale = 0.15f;
        public float maxScale = 80f;

        static Camera cachedCamera;

        void LateUpdate()
        {
            Camera cam = cachedCamera;
            if (cam == null || !cam.isActiveAndEnabled) cam = cachedCamera = Camera.main;
            if (cam == null) return;

            Vector3 toLabel = transform.position - cam.transform.position;
            if (toLabel.sqrMagnitude < 1e-6f) return;
            transform.rotation = Quaternion.LookRotation(toLabel, Vector3.up);
            if (keepReadableSize)
            {
                float s = Mathf.Clamp(toLabel.magnitude * sizePerMeter, minScale, maxScale);
                transform.localScale = new Vector3(s, s, s);
            }
        }
    }
}
