using System;
using System.Collections.Generic;
using System.Globalization;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace ArGolfCoach.Visualization
{
    /// <summary>
    /// The shot numbers as floating tiles: six at a time in three rows of two, each showing its
    /// change from the previous shot in the bottom-left. The Edit stats button above the grid opens
    /// a menu that lays out every stat (the extra ones fill column 3, then 4, and so on); tapping a
    /// tile picks or drops it, up to six. A separate shot card holds the shot number and name, the
    /// coaching cue and the Show/Hide lines button. It builds its own world-space canvases, so you
    /// only need to add the component. BallPlacer forwards the controller ray through Hover and Click.
    /// </summary>
    public class ShotStatsPanel : MonoBehaviour
    {
        public enum Placement { NearTee, FollowHead, ViewCorner, InRoom }

        [Header("Placement")]
        public Placement placement = Placement.NearTee;
        [Tooltip("Where the stat grid sits relative to the ball (x right, y up, z toward target), in meters.")]
        public Vector3 offsetFromTee = new Vector3(1.4f, 1.35f, 1.2f);
        [Tooltip("FollowHead: distance in front of the headset.")]
        public float followDistance = 1.3f;
        [Tooltip("FollowHead: offset in view space (x right, y up). Keeps the grid out of the way of the ball.")]
        public Vector2 followViewOffset = new Vector2(0.55f, -0.05f);
        public float followSmoothing = 3f;
        [Tooltip("ViewCorner: head-locked HUD. x right, y up, z forward from the eyes, in meters.")]
        public Vector3 cornerOffset = new Vector3(0.38f, 0.2f, 1f);
        public float cornerSmoothing = 15f;
        [Tooltip("InRoom: where the stat grid appears at launch, from the eyes (x right, y up, z forward), in meters. " +
                 "It then stays put in the room; grab the bar under it to move it.")]
        public Vector3 roomOffset = new Vector3(0.25f, 0f, 1.3f);
        public bool faceThePlayer = true;

        [Header("Look")]
        public TMP_FontAsset font;
        [Tooltip("One stat tile, in canvas pixels.")]
        public Vector2 tileSizePixels = new Vector2(280f, 210f);
        public float tileGapPixels = 14f;
        [Tooltip("World size of one canvas pixel. 0.001 = 1 mm. At 0.0008 a tile is about 22 x 17 cm.")]
        public float metersPerPixel = 0.0009f;
        [Tooltip("Background of the shot card. The setup card uses it too.")]
        public Color backgroundColor = VizColors.Panel;
        public bool showCue = true;

        /// <summary>The Show/Hide lines button on the shot card was pressed.</summary>
        public event Action LinesButtonPressed;

        /// <summary>The stat grid's canvas. Its pivot is its top-left corner.</summary>
        public RectTransform Grid { get { Build(); return gridRect; } }
        /// <summary>World position of the first tile's top-left corner, for lining cards up beside the grid.</summary>
        public Vector3 TilesTopLeft { get { Build(); return gridRect.TransformPoint(new Vector3(0f, -TilesTop, 0f)); } }
        /// <summary>InRoom: true once the grid has been put in front of the player.</summary>
        public bool Spawned { get; private set; }

        // Stats in menu order. The left/right ones are + = right.
        enum Stat
        {
            Carry, Side, ClubPath, FaceAngle, ClubSpeed, BallSpeed, SmashFactor, AttackAngle, FaceToPath,
            LaunchAngle, LaunchDirection, SpinRate, SpinAxis, Height, LandingAngle, HangTime
        }

        enum Unit { Distance, Height, Speed, Degrees, Rpm, Ratio, Seconds }

        delegate float? StatValue(ShotData shot, FlightResult flight, VisualizationSettings s);

        class StatDef
        {
            public readonly string label;
            public readonly Unit unit;
            public readonly bool leftRight; // reads "2.1 R" or "0.4 L"
            public readonly StatValue value; // null when the shot has no such number

            public StatDef(string label, Unit unit, bool leftRight, StatValue value)
            {
                this.label = label;
                this.unit = unit;
                this.leftRight = leftRight;
                this.value = value;
            }
        }

        // Same order as Stat.
        static readonly StatDef[] Defs =
        {
            new StatDef("CARRY", Unit.Distance, false, (shot, f, s) => f == null ? (float?)null : s.ToDisplayDistance(f.carryMeters)),
            new StatDef("SIDE", Unit.Distance, true, (shot, f, s) => f == null ? (float?)null : s.ToDisplayDistance(f.offlineMeters)),
            new StatDef("CLUB PATH", Unit.Degrees, true, (shot, f, s) => ClubValue(shot, shot.club.pathAngleDeg)),
            new StatDef("FACE ANG.", Unit.Degrees, true, (shot, f, s) => ClubValue(shot, shot.club.faceAngleDeg)),
            new StatDef("CLUB SPEED", Unit.Speed, false, (shot, f, s) => ClubValue(shot, shot.club.speedMph)),
            new StatDef("BALL SPEED", Unit.Speed, false, (shot, f, s) => shot.ball.speedMph),
            new StatDef("SMASH FAC.", Unit.Ratio, false, (shot, f, s) => ClubValue(shot, shot.SmashFactor)),
            new StatDef("ATTACK ANG.", Unit.Degrees, false, (shot, f, s) => ClubValue(shot, shot.club.attackAngleDeg)),
            new StatDef("FACE TO PATH", Unit.Degrees, true, (shot, f, s) => ClubValue(shot, shot.FaceToPathDeg)),
            new StatDef("LAUNCH ANG.", Unit.Degrees, false, (shot, f, s) => shot.ball.launchAngleDeg),
            new StatDef("LAUNCH DIR.", Unit.Degrees, true, (shot, f, s) => s.LaunchDirectionRightDeg(shot)),
            new StatDef("SPIN RATE", Unit.Rpm, false, (shot, f, s) => shot.ball.TotalSpinRpm),
            new StatDef("SPIN AXIS", Unit.Degrees, true, (shot, f, s) =>
                Mathf.Atan2(s.SidespinRightRpm(shot), Mathf.Max(1f, shot.ball.backspinRpm)) * Mathf.Rad2Deg),
            new StatDef("HEIGHT", Unit.Height, false, (shot, f, s) => f == null ? (float?)null : HeightValue(f.apexMeters, s)),
            new StatDef("LAND. ANG.", Unit.Degrees, false, (shot, f, s) => f == null || f.points.Count < 2 ? (float?)null : f.LandingAngleDeg),
            new StatDef("HANG TIME", Unit.Seconds, false, (shot, f, s) => f == null ? (float?)null : f.hangTimeSeconds),
        };

        static readonly Stat[] DefaultStats = { Stat.Carry, Stat.Side, Stat.ClubPath, Stat.FaceAngle, Stat.ClubSpeed, Stat.BallSpeed };

        const int Columns = 2, Rows = 3, MaxShown = Columns * Rows;
        const float ButtonRowHeight = 56f, ButtonGap = 14f, MenuButtonWidth = 190f; // Edit stats button above the tiles
        const float WarningRowHeight = 60f;                                         // red warning below the tiles
        const float WarningSeconds = 2.5f, WarningFadeSeconds = 0.5f;
        const float TileRadius = 14f, DimmedAlpha = 0.7f;
        const float CardWidth = 560f, CardHeight = 250f, CardPad = 32f, LinesButtonWidth = 150f;
        const float CardGap = 0.04f; // meters between the shot card and the grid

        static readonly Color ButtonColor = new Color(1f, 1f, 1f, 0.10f);
        static readonly Color ButtonHoverColor = new Color(1f, 1f, 1f, 0.28f);
        static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

        class Tile
        {
            public RectTransform rect;
            public CanvasGroup group;
            public Image background, border, boxFill, boxOutline, check;
            public GameObject box;
            public TextMeshProUGUI label, value, change, unit;
        }

        enum Control { None, MenuButton, LinesButton, Tile }

        RectTransform gridRect, cardRect;
        GrabHandle gridHandle, cardHandle;
        Tile[] tiles;
        RectTransform menuButton, linesButton;
        Image menuButtonBg, menuButtonBorder, linesButtonBg;
        TextMeshProUGUI menuButtonLabel, linesButtonLabel, warning, header, cue;
        float warningStart = float.NegativeInfinity;

        // The grid, in slot order (row by row). Fewer than six close up.
        readonly List<Stat> shown = new List<Stat>(DefaultStats);
        // While the menu is open the tiles stay where they were when it opened: the six slots in
        // columns 1-2 and the rest from column 3 on. Closing it puts new picks into freed slots.
        bool menuOpen;
        readonly Stat?[] menuSlots = new Stat?[MaxShown];
        readonly List<Stat> menuExtras = new List<Stat>();
        readonly List<Stat> newPicks = new List<Stat>();
        bool[] selected;

        // Latest and previous shot, by stat. Null = no number.
        float?[] current, previous;
        ShotData currentShot;
        bool waiting;
        VisualizationSettings units = new VisualizationSettings();

        int hoverTile = -1;
        bool hoverMenu, hoverLines;
        float pulse;
        Pose tee = new Pose(Vector3.zero, Quaternion.identity);
        bool hasTee;

        void Awake() { Build(); }

        public void SetTee(Pose teePose) { tee = teePose; hasTee = true; }

        public void ShowWaiting(string message)
        {
            Build();
            SetVisible(true);
            waiting = true;
            RefreshValues();
            header.text = "<size=70%><color=" + VizColors.ToHex(VizColors.TextMuted) + ">SWINGLAB</color></size>\n" + message;
            cue.text = "";
        }

        public void Show(ShotData shot, FlightResult flight, ShotShape shape, VisualizationSettings s)
        {
            Build();
            SetVisible(true);
            units = s;
            if (shot != currentShot)
            {
                for (int i = 0; i < Defs.Length; i++)
                {
                    previous[i] = current[i];
                    current[i] = Defs[i].value(shot, flight, s);
                }
                currentShot = shot;
                pulse = 1f;
            }
            waiting = false;
            RefreshValues();

            string accent = VizColors.ToHex(shape.isMiss ? VizColors.Miss : VizColors.Good);
            header.text = "<size=60%><color=" + VizColors.ToHex(VizColors.TextMuted) + ">SHOT " + shot.shotId + "</color></size>\n" +
                          "<color=" + accent + "><b>" + shape.name + "</b></color>";
            cue.text = showCue && !string.IsNullOrEmpty(shape.cue) ? "<b>Try:</b> " + shape.cue : "";
        }

        /// <summary>Forgets the shots shown so far, so the next one has nothing to compare against.</summary>
        public void ForgetShots()
        {
            Build();
            for (int i = 0; i < Defs.Length; i++) current[i] = previous[i] = null;
            currentShot = null;
            RefreshValues();
        }

        public void Hide() { if (gridRect != null) SetVisible(false); }

        /// <summary>Shows the shot card's lines button with this label, or hides it.</summary>
        public void SetLinesButton(bool visible, string label)
        {
            Build();
            linesButton.gameObject.SetActive(visible);
            linesButtonLabel.text = label;
        }

        /// <summary>Opens or closes the stat menu, as the Edit stats / Done button does.</summary>
        public void SetMenuOpen(bool open)
        {
            Build();
            if (open == menuOpen) return;
            if (open)
            {
                for (int i = 0; i < MaxShown; i++) menuSlots[i] = i < shown.Count ? shown[i] : (Stat?)null;
                menuExtras.Clear();
                for (int i = 0; i < Defs.Length; i++)
                {
                    selected[i] = shown.Contains((Stat)i);
                    if (!selected[i]) menuExtras.Add((Stat)i);
                }
                newPicks.Clear();
            }
            else
            {
                // Kept stats stay in their slots; each new pick takes the first free slot.
                var slots = new Stat?[MaxShown];
                for (int i = 0; i < MaxShown; i++)
                    if (menuSlots[i].HasValue && selected[(int)menuSlots[i].Value]) slots[i] = menuSlots[i];
                int free = 0;
                foreach (Stat pick in newPicks)
                {
                    while (slots[free].HasValue) free++;
                    slots[free] = pick;
                }
                shown.Clear();
                foreach (Stat? s in slots) if (s.HasValue) shown.Add(s.Value);
            }
            menuOpen = open;
            menuButtonLabel.text = open ? "Done" : "Edit stats";
            warningStart = float.NegativeInfinity;
            Layout();
        }

        /// <summary>Highlights the button or tile at a ray point on the grid or the shot card.
        /// Pass a null handle when the ray is elsewhere. True when a control is under the point.</summary>
        public bool Hover(GrabHandle handle, Vector3 point)
        {
            if (gridRect == null) return false;
            Control c = ControlAt(handle, point, out int tile);
            SetHover(c, tile);
            return c != Control.None;
        }

        /// <summary>Presses the button or tile at a ray point (see Hover).</summary>
        public void Click(GrabHandle handle, Vector3 point)
        {
            if (gridRect == null) return;
            switch (ControlAt(handle, point, out int tile))
            {
                case Control.MenuButton: SetMenuOpen(!menuOpen); break;
                case Control.LinesButton: if (LinesButtonPressed != null) LinesButtonPressed(); break;
                case Control.Tile: Toggle((Stat)tile); break;
            }
        }

        Control ControlAt(GrabHandle handle, Vector3 point, out int tile)
        {
            tile = -1;
            if (handle == null) return Control.None;
            if (handle.Card == cardRect)
                return linesButton.gameObject.activeInHierarchy && GrabHandle.Contains(linesButton, point) ? Control.LinesButton : Control.None;
            if (handle.Card != gridRect) return Control.None;
            if (GrabHandle.Contains(menuButton, point)) return Control.MenuButton;
            if (!menuOpen) return Control.None;
            for (int i = 0; i < tiles.Length; i++)
            {
                if (!tiles[i].rect.gameObject.activeSelf || !GrabHandle.Contains(tiles[i].rect, point)) continue;
                tile = i;
                return Control.Tile;
            }
            return Control.None;
        }

        void Toggle(Stat stat)
        {
            int i = (int)stat;
            if (selected[i])
            {
                selected[i] = false;
                newPicks.Remove(stat);
            }
            else if (SelectedCount() >= MaxShown)
            {
                warningStart = Time.time;
                return;
            }
            else
            {
                selected[i] = true;
                if (Array.IndexOf(menuSlots, (Stat?)stat) < 0) newPicks.Add(stat);
            }
            RefreshTileStates();
        }

        int SelectedCount()
        {
            int n = 0;
            foreach (bool on in selected) if (on) n++;
            return n;
        }

        void SetHover(Control c, int tile)
        {
            int t = c == Control.Tile ? tile : -1;
            bool menu = c == Control.MenuButton, lines = c == Control.LinesButton;
            if (t == hoverTile && menu == hoverMenu && lines == hoverLines) return;
            hoverTile = t;
            hoverMenu = menu;
            hoverLines = lines;
            menuButtonBg.color = menu ? VizColors.StatTileHover : VizColors.StatTile;
            menuButtonBorder.color = menu ? VizColors.StatTileHoverBorder : VizColors.StatTileBorder;
            linesButtonBg.color = lines ? ButtonHoverColor : ButtonColor;
            RefreshTileStates();
        }

        // Places the tiles and sizes the grid canvas to fit. Closed: the shown stats, two per row.
        // Open: the six slots in columns 1-2, then the other stats down column 3, 4, and so on.
        void Layout()
        {
            foreach (Tile t in tiles) t.rect.gameObject.SetActive(false);
            int columns = Columns, rows;
            if (menuOpen)
            {
                for (int i = 0; i < MaxShown; i++)
                    if (menuSlots[i].HasValue) Place(tiles[(int)menuSlots[i].Value], i / Columns, i % Columns);
                for (int j = 0; j < menuExtras.Count; j++)
                    Place(tiles[(int)menuExtras[j]], j % Rows, Columns + j / Rows);
                rows = Rows;
                columns += (menuExtras.Count + Rows - 1) / Rows;
            }
            else
            {
                for (int i = 0; i < shown.Count; i++) Place(tiles[(int)shown[i]], i / Columns, i % Columns);
                rows = (shown.Count + Columns - 1) / Columns;
            }
            gridRect.sizeDelta = new Vector2(Span(columns, tileSizePixels.x), TilesTop + Span(rows, tileSizePixels.y) + WarningRowHeight);
            RefreshTileStates();
        }

        void Place(Tile t, int row, int column)
        {
            t.rect.gameObject.SetActive(true);
            t.rect.anchoredPosition = new Vector2(
                column * (tileSizePixels.x + tileGapPixels) + tileSizePixels.x * 0.5f,
                -(TilesTop + row * (tileSizePixels.y + tileGapPixels) + tileSizePixels.y * 0.5f));
        }

        float TilesTop { get { return ButtonRowHeight + ButtonGap; } }

        float Span(int count, float size) { return count > 0 ? count * size + (count - 1) * tileGapPixels : 0f; }

        // Checkboxes and dimming in the menu, and the hover highlight.
        void RefreshTileStates()
        {
            for (int i = 0; i < tiles.Length; i++)
            {
                Tile t = tiles[i];
                bool on = !menuOpen || selected[i];
                t.box.SetActive(menuOpen);
                t.boxFill.enabled = on;
                t.check.enabled = on;
                t.boxOutline.enabled = !on;
                t.group.alpha = on ? 1f : DimmedAlpha;
                bool hover = menuOpen && i == hoverTile;
                t.background.color = hover ? VizColors.StatTileHover : VizColors.StatTile;
                t.border.color = hover ? VizColors.StatTileHoverBorder : VizColors.StatTileBorder;
            }
        }

        void RefreshValues()
        {
            for (int i = 0; i < tiles.Length; i++)
            {
                StatDef d = Defs[i];
                int decimals = Decimals(d.unit, units);
                float? now = waiting ? null : current[i];
                tiles[i].value.text = now.HasValue ? FormatValue(now.Value, decimals, d.leftRight) : "---";
                tiles[i].change.text = FormatChange(now, previous[i], decimals);
                tiles[i].unit.text = UnitLabel(d.unit, units);
            }
        }

        static float? ClubValue(ShotData shot, float value) { return shot.HasClubData ? value : (float?)null; }

        static float HeightValue(float meters, VisualizationSettings s)
        {
            return s.distanceUnits == DistanceUnits.Yards ? meters * 3.28084f : meters;
        }

        static string UnitLabel(Unit u, VisualizationSettings s)
        {
            bool yards = s.distanceUnits == DistanceUnits.Yards;
            switch (u)
            {
                case Unit.Distance: return yards ? "yds" : "m";
                case Unit.Height: return yards ? "ft" : "m";
                case Unit.Speed: return "mph";
                case Unit.Degrees: return "deg";
                case Unit.Rpm: return "rpm";
                case Unit.Seconds: return "sec";
                default: return "";
            }
        }

        static int Decimals(Unit u, VisualizationSettings s)
        {
            switch (u)
            {
                case Unit.Rpm: return 0;
                case Unit.Height: return s.distanceUnits == DistanceUnits.Yards ? 0 : 1;
                case Unit.Ratio: return 2;
                default: return 1;
            }
        }

        static float Round(float v, int decimals)
        {
            float r = (float)Math.Round(v, decimals, MidpointRounding.AwayFromZero);
            return r == 0f ? 0f : r; // never "-0.0"
        }

        static string Number(float v, int decimals)
        {
            return v.ToString(decimals == 0 ? "0" : "0." + new string('0', decimals), Invariant);
        }

        // "105.6", or "2.1 R" / "0.4 L" for the left/right stats.
        static string FormatValue(float v, int decimals, bool leftRight)
        {
            float r = Round(v, decimals);
            if (!leftRight || r == 0f) return Number(r, decimals);
            return Number(Mathf.Abs(r), decimals) + "<size=55%> " + (r > 0f ? "R" : "L") + "</size>";
        }

        // Change from the previous shot as shown: "+2.3", "-1.0", "±0.0", or "±---" with nothing to compare.
        // For the left/right stats + means it moved right.
        static string FormatChange(float? now, float? before, int decimals)
        {
            if (!now.HasValue || !before.HasValue) return "±---";
            float d = Round(Round(now.Value, decimals) - Round(before.Value, decimals), decimals);
            if (d == 0f) return "±" + Number(0f, decimals);
            return (d > 0f ? "+" : "-") + Number(Mathf.Abs(d), decimals);
        }

        void LateUpdate()
        {
            if (gridRect == null || !gridRect.gameObject.activeSelf) return;
            Camera cam = Camera.main;

            if (placement == Placement.InRoom)
            {
                // Placed once in front of the player; after that only the grab bars move the grid and the shot card.
                if (!Spawned && GrabHandle.HeadReady(cam))
                {
                    Pose p = GrabHandle.SpawnPose(cam.transform, roomOffset);
                    PlaceGrid(p.position, p.rotation);
                    PlaceShotCardBesideGrid();
                    Spawned = true;
                }
            }
            else
            {
                Vector3 center = GridCenter;
                Quaternion rotation = gridRect.rotation;
                if (placement == Placement.FollowHead && cam != null)
                {
                    Transform head = cam.transform;
                    Vector3 flatForward = Vector3.ProjectOnPlane(head.forward, Vector3.up).normalized;
                    if (flatForward.sqrMagnitude < 0.01f) flatForward = Vector3.forward;
                    Vector3 right = Vector3.Cross(Vector3.up, flatForward);
                    Vector3 goal = head.position + flatForward * followDistance + right * followViewOffset.x + Vector3.up * followViewOffset.y;
                    center = Vector3.Lerp(center, goal, 1f - Mathf.Exp(-followSmoothing * Time.deltaTime));
                }
                else if (placement == Placement.ViewCorner && cam != null)
                {
                    // Stays in the top-right of view, wherever the player looks
                    Transform head = cam.transform;
                    float k = 1f - Mathf.Exp(-cornerSmoothing * Time.deltaTime);
                    center = Vector3.Lerp(center, head.TransformPoint(cornerOffset), k);
                    rotation = Quaternion.Slerp(rotation, head.rotation, k);
                }
                else if (hasTee)
                {
                    center = tee.position + tee.rotation * offsetFromTee;
                }

                if (faceThePlayer && cam != null && placement != Placement.ViewCorner)
                {
                    Vector3 away = center - cam.transform.position;
                    away.y = 0f; // stay upright
                    if (away.sqrMagnitude > 1e-4f) rotation = Quaternion.LookRotation(away, Vector3.up);
                }
                PlaceGrid(center, rotation);
                PlaceShotCardBesideGrid();
            }

            // Small pop on the tiles when a new shot arrives.
            if (pulse > 0f)
            {
                pulse = Mathf.Max(0f, pulse - Time.deltaTime * 4f);
                float s = 1f + 0.06f * pulse;
                foreach (Tile t in tiles) t.rect.localScale = new Vector3(s, s, 1f);
            }

            warning.alpha = Mathf.Clamp01((WarningSeconds - (Time.time - warningStart)) / WarningFadeSeconds);
        }

        // The center of the closed six-tile grid, with its button and warning rows. Placement is
        // measured from here, so opening the menu grows the grid to the right without moving it.
        Vector3 HomeCenterLocal
        {
            get
            {
                float width = Span(Columns, tileSizePixels.x);
                float height = TilesTop + Span(Rows, tileSizePixels.y) + WarningRowHeight;
                return new Vector3(width * 0.5f, -height * 0.5f, 0f);
            }
        }

        Vector3 GridCenter { get { return gridRect.TransformPoint(HomeCenterLocal); } }

        void PlaceGrid(Vector3 center, Quaternion rotation)
        {
            gridRect.SetPositionAndRotation(center - rotation * Vector3.Scale(HomeCenterLocal, gridRect.lossyScale), rotation);
        }

        // Left of the tiles with the tops lined up. SetupPanel moves it under the setup card instead.
        void PlaceShotCardBesideGrid()
        {
            PlaceShotCard(TilesTopLeft - gridRect.right * CardGap, gridRect.rotation);
        }

        /// <summary>Puts the shot card with its top-right corner at a world point.</summary>
        public void PlaceShotCard(Vector3 topRight, Quaternion rotation)
        {
            Build();
            Vector3 toCenter = Vector3.Scale(new Vector3(-CardWidth * 0.5f, -CardHeight * 0.5f, 0f), cardRect.lossyScale);
            cardRect.SetPositionAndRotation(topRight + rotation * toCenter, rotation);
        }

        void SetVisible(bool on)
        {
            gridRect.gameObject.SetActive(on);
            cardRect.gameObject.SetActive(on);
        }

        void Build()
        {
            if (gridRect != null) return;
            current = new float?[Defs.Length];
            previous = new float?[Defs.Length];
            selected = new bool[Defs.Length];

            // The grid has no background, only tiles. Its pivot is the top-left corner so the
            // menu's extra columns grow to the right.
            gridRect = NewCanvas("Stat Grid Canvas");
            gridRect.pivot = new Vector2(0f, 1f);
            float shownWidth = Span(Columns, tileSizePixels.x);
            if (placement == Placement.InRoom)
            {
                gridHandle = GrabHandle.Add(gridRect);
                gridHandle.PinBar(shownWidth * 0.5f);
            }

            menuButtonBg = NewImage("Edit Stats Button", gridRect, VizColors.StatTile);
            VizUtil.MakeRounded(menuButtonBg, TileRadius);
            menuButton = menuButtonBg.rectTransform;
            PlaceTopLeft(menuButton, shownWidth - MenuButtonWidth, 0f, MenuButtonWidth, ButtonRowHeight);
            menuButtonBorder = AddBorder(menuButton);
            menuButtonLabel = Text("Label", menuButton, 26f, TextAlignmentOptions.Center);
            Stretch(menuButtonLabel.rectTransform, 0f, 0f, 0f, 0f);
            menuButtonLabel.text = "Edit stats";

            tiles = new Tile[Defs.Length];
            for (int i = 0; i < Defs.Length; i++) tiles[i] = NewTile(Defs[i]);

            // Bold with a dark outline, since there's no card behind it to read it against.
            warning = Text("Warning", gridRect, 30f, TextAlignmentOptions.Center);
            RectTransform w = warning.rectTransform;
            w.anchorMin = w.anchorMax = w.pivot = Vector2.zero;
            w.anchoredPosition = Vector2.zero;
            w.sizeDelta = new Vector2(shownWidth, WarningRowHeight);
            warning.color = VizColors.Warning;
            warning.fontStyle = FontStyles.Bold;
            warning.outlineWidth = 0.25f;
            warning.outlineColor = new Color32(0, 0, 0, 220);
            warning.text = "Max " + MaxShown + " stats. Deselect one first.";
            warning.alpha = 0f;

            BuildShotCard();
            Layout();
            ShowWaiting("Waiting for a shot…");
        }

        // Shot number and name, the coaching cue, and the Show/Hide lines button.
        void BuildShotCard()
        {
            cardRect = NewCanvas("Shot Card Canvas");
            cardRect.sizeDelta = new Vector2(CardWidth, CardHeight);
            if (placement == Placement.InRoom) cardHandle = GrabHandle.Add(cardRect);

            var bg = NewImage("Background", cardRect, backgroundColor);
            Stretch(bg.rectTransform, 0f, 0f, 0f, 0f);

            // Header stops short of the lines button in the top-right corner.
            header = Text("Header", cardRect, 44f, TextAlignmentOptions.TopLeft);
            Stretch(header.rectTransform, CardPad, 28f, CardPad + LinesButtonWidth + 16f, CardHeight - 140f);

            linesButtonBg = NewImage("Lines Button", cardRect, ButtonColor);
            linesButton = linesButtonBg.rectTransform;
            linesButton.anchorMin = linesButton.anchorMax = linesButton.pivot = new Vector2(1f, 1f);
            linesButton.anchoredPosition = new Vector2(-CardPad, -CardPad);
            linesButton.sizeDelta = new Vector2(LinesButtonWidth, 56f);
            linesButtonLabel = Text("Label", linesButton, 24f, TextAlignmentOptions.Center);
            Stretch(linesButtonLabel.rectTransform, 0f, 0f, 0f, 0f);
            linesButton.gameObject.SetActive(false);

            cue = Text("Cue", cardRect, 25f, TextAlignmentOptions.TopLeft);
            Stretch(cue.rectTransform, CardPad, 150f, CardPad, 16f);
        }

        Tile NewTile(StatDef def)
        {
            float w = tileSizePixels.x, h = tileSizePixels.y;
            var t = new Tile();
            t.background = NewImage(def.label, gridRect, VizColors.StatTile);
            VizUtil.MakeRounded(t.background, TileRadius);
            t.rect = t.background.rectTransform;
            t.rect.anchorMin = t.rect.anchorMax = new Vector2(0f, 1f); // pivot stays centered for the pop
            t.rect.sizeDelta = tileSizePixels;
            t.group = t.rect.gameObject.AddComponent<CanvasGroup>();
            t.border = AddBorder(t.rect);

            // Label clears the checkbox on both sides so it stays centered.
            t.label = Text("Label", t.rect, 22f, TextAlignmentOptions.Center);
            PlaceTopLeft(t.label.rectTransform, 50f, 12f, w - 100f, 34f);
            t.label.color = VizColors.StatLabel;
            t.label.text = def.label;
            AutoSize(t.label, 16f, 22f);

            t.value = Text("Value", t.rect, 88f, TextAlignmentOptions.Center);
            PlaceTopLeft(t.value.rectTransform, 14f, 50f, w - 28f, h - 100f);
            t.value.fontStyle = FontStyles.Bold;
            AutoSize(t.value, 44f, 88f);

            t.change = Text("Change", t.rect, 22f, TextAlignmentOptions.BottomLeft);
            PlaceTopLeft(t.change.rectTransform, 16f, h - 46f, w * 0.4f, 34f);
            t.change.color = VizColors.StatChange;

            t.unit = Text("Unit", t.rect, 22f, TextAlignmentOptions.Bottom);
            PlaceTopLeft(t.unit.rectTransform, w * 0.3f, h - 46f, w * 0.4f, 34f);
            t.unit.fontStyle = FontStyles.Bold;

            // Menu only: green with a white check when picked, an empty outline when not.
            t.box = new GameObject("Checkbox", typeof(RectTransform));
            var boxRect = t.box.GetComponent<RectTransform>();
            boxRect.SetParent(t.rect, false);
            PlaceTopLeft(boxRect, 12f, 12f, 30f, 30f);
            t.boxFill = NewImage("Fill", boxRect, VizColors.Check);
            VizUtil.MakeRounded(t.boxFill, 7f);
            Stretch(t.boxFill.rectTransform, 0f, 0f, 0f, 0f);
            t.boxOutline = NewImage("Outline", boxRect, Color.white);
            VizUtil.MakeRounded(t.boxOutline, 7f, 2.5f);
            Stretch(t.boxOutline.rectTransform, 0f, 0f, 0f, 0f);
            t.check = NewImage("Check", boxRect, Color.white);
            t.check.sprite = VizUtil.CheckSprite;
            t.check.preserveAspect = true;
            Stretch(t.check.rectTransform, 3f, 3f, 3f, 3f);
            return t;
        }

        static Image AddBorder(RectTransform parent)
        {
            var border = NewImage("Border", parent, VizColors.StatTileBorder);
            VizUtil.MakeRounded(border, TileRadius, 2f);
            Stretch(border.rectTransform, 0f, 0f, 0f, 0f);
            return border;
        }

        RectTransform NewCanvas(string name)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var canvas = go.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            go.transform.localScale = Vector3.one * metersPerPixel;
            return go.GetComponent<RectTransform>();
        }

        static Image NewImage(string name, Transform parent, Color color)
        {
            var img = new GameObject(name).AddComponent<Image>();
            img.transform.SetParent(parent, false);
            img.color = color;
            img.raycastTarget = false;
            return img;
        }

        TextMeshProUGUI Text(string name, Transform parent, float size, TextAlignmentOptions align)
        {
            var t = new GameObject(name).AddComponent<TextMeshProUGUI>();
            t.transform.SetParent(parent, false);
            if (font != null) t.font = font;
            t.fontSize = size;
            t.color = VizColors.Text;
            t.alignment = align;
            t.richText = true;
            t.lineSpacing = 4f;
            t.overflowMode = TextOverflowModes.Overflow;
            t.raycastTarget = false;
            return t;
        }

        static void AutoSize(TextMeshProUGUI t, float min, float max)
        {
            t.textWrappingMode = TextWrappingModes.NoWrap;
            t.enableAutoSizing = true;
            t.fontSizeMin = min;
            t.fontSizeMax = max;
        }

        // Top-left anchored rect, in pixels from the parent's top-left corner.
        static void PlaceTopLeft(RectTransform rt, float left, float top, float width, float height)
        {
            rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0f, 1f);
            rt.anchoredPosition = new Vector2(left, -top);
            rt.sizeDelta = new Vector2(width, height);
        }

        // Insets from the left, top, right and bottom edges of the parent, in pixels.
        static void Stretch(RectTransform rt, float left, float top, float right, float bottom)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = new Vector2(left, bottom);
            rt.offsetMax = new Vector2(-right, -top);
        }
    }
}
