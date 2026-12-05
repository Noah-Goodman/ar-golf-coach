using UnityEngine;

public sealed class ChipSpeechRig : MonoBehaviour
{
    [SerializeField] SkinnedMeshRenderer face;
    const string JawOpen = "AK_25_JawOpen";
    int jawIndex = -1;

    void Awake()
    {
        // FBX imports can qualify shape names with their deformer name.
        var mesh = face.sharedMesh;
        for (int i = 0; i < mesh.blendShapeCount; i++)
        {
            var name = mesh.GetBlendShapeName(i);
            if (name == JawOpen || name.EndsWith("." + JawOpen, System.StringComparison.Ordinal))
            {
                jawIndex = i;
                break;
            }
        }
    }

    public void SetMouthOpen(float amount)
    {
        if (jawIndex >= 0) face.SetBlendShapeWeight(jawIndex, 75f * Mathf.Clamp01(amount));
    }
}
