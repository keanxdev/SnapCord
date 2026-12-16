namespace SnapCord.Core.Geometry;

/// <summary>
/// Represents a rectangle in WPF logical device-independent pixels (DIPs)
/// relative to a monitor overlay's top-left corner.
/// </summary>
public readonly record struct LogicalRect(double X, double Y, double Width, double Height)
{
    public double Right => X + Width;
    public double Bottom => Y + Height;
    public bool IsEmpty => Width <= 0 || Height <= 0;

    public bool Contains(double px, double py) =>
        px >= X && px <= Right && py >= Y && py <= Bottom;
}
