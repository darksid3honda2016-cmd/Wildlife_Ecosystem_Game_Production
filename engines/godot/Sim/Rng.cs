// Seeded PRNG (mulberry32), bit-identical to the Three.js reference implementation.
namespace Wildlife.Sim;

public sealed class Rng
{
    private uint _a;
    public Rng(uint seed) { _a = seed; }
    /// <summary>Float in [0, 1).</summary>
    public double Next()
    {
        unchecked
        {
            _a += 0x6D2B79F5u;
            uint t = _a;
            t = (t ^ (t >> 15)) * (t | 1u);
            t ^= t + (t ^ (t >> 7)) * (t | 61u);
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    }
}
