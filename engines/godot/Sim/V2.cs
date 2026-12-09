// Double-precision 2D vector (sim space: meters, +y north). Engine layers convert to their own vector types.
using System;

namespace Wildlife.Sim;

public readonly record struct V2(double X, double Y)
{
    public static readonly V2 Zero = new(0, 0);
    public static V2 operator +(V2 a, V2 b) => new(a.X + b.X, a.Y + b.Y);
    public static V2 operator -(V2 a, V2 b) => new(a.X - b.X, a.Y - b.Y);
    public static V2 operator *(V2 a, double s) => new(a.X * s, a.Y * s);
    public static V2 operator /(V2 a, double s) => new(a.X / s, a.Y / s);
    public double Length => Math.Sqrt(X * X + Y * Y);
    public double DistanceTo(V2 o) => Math.Sqrt((X - o.X) * (X - o.X) + (Y - o.Y) * (Y - o.Y));
    public bool IsFinite => double.IsFinite(X) && double.IsFinite(Y);
    public V2 Rotated(double a) { var c = Math.Cos(a); var s = Math.Sin(a); return new(X * c - Y * s, X * s + Y * c); }
}
