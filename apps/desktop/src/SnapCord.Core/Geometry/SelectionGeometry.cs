namespace SnapCord.Core.Geometry;

public enum ResizeHandle
{
    None,
    Move,
    NorthWest,
    North,
    NorthEast,
    East,
    SouthEast,
    South,
    SouthWest,
    West
}

/// <summary>
/// Pure geometry operations for creating, moving, and resizing the interactive
/// screenshot selection rectangle inside a monitor's logical bounds.
/// </summary>
public static class SelectionGeometry
{
    public static LogicalRect CreateFromDrag(
        double startX,
        double startY,
        double currentX,
        double currentY,
        double boundsWidth,
        double boundsHeight)
    {
        double clampedStartX = Math.Clamp(startX, 0, boundsWidth);
        double clampedStartY = Math.Clamp(startY, 0, boundsHeight);
        double clampedCurrentX = Math.Clamp(currentX, 0, boundsWidth);
        double clampedCurrentY = Math.Clamp(currentY, 0, boundsHeight);

        double left = Math.Min(clampedStartX, clampedCurrentX);
        double top = Math.Min(clampedStartY, clampedCurrentY);
        double right = Math.Max(clampedStartX, clampedCurrentX);
        double bottom = Math.Max(clampedStartY, clampedCurrentY);

        return new LogicalRect(left, top, right - left, bottom - top);
    }

    public static LogicalRect Move(
        LogicalRect original,
        double deltaX,
        double deltaY,
        double boundsWidth,
        double boundsHeight)
    {
        double maxLeft = Math.Max(0, boundsWidth - original.Width);
        double maxTop = Math.Max(0, boundsHeight - original.Height);

        double newX = Math.Clamp(original.X + deltaX, 0, maxLeft);
        double newY = Math.Clamp(original.Y + deltaY, 0, maxTop);

        return new LogicalRect(newX, newY, original.Width, original.Height);
    }

    public static LogicalRect Resize(
        LogicalRect original,
        ResizeHandle handle,
        double deltaX,
        double deltaY,
        double boundsWidth,
        double boundsHeight,
        double minWidth,
        double minHeight)
    {
        double left = original.X;
        double top = original.Y;
        double right = original.Right;
        double bottom = original.Bottom;

        switch (handle)
        {
            case ResizeHandle.NorthWest:
                left = Math.Clamp(left + deltaX, 0, right - minWidth);
                top = Math.Clamp(top + deltaY, 0, bottom - minHeight);
                break;

            case ResizeHandle.North:
                top = Math.Clamp(top + deltaY, 0, bottom - minHeight);
                break;

            case ResizeHandle.NorthEast:
                right = Math.Clamp(right + deltaX, left + minWidth, boundsWidth);
                top = Math.Clamp(top + deltaY, 0, bottom - minHeight);
                break;

            case ResizeHandle.East:
                right = Math.Clamp(right + deltaX, left + minWidth, boundsWidth);
                break;

            case ResizeHandle.SouthEast:
                right = Math.Clamp(right + deltaX, left + minWidth, boundsWidth);
                bottom = Math.Clamp(bottom + deltaY, top + minHeight, boundsHeight);
                break;

            case ResizeHandle.South:
                bottom = Math.Clamp(bottom + deltaY, top + minHeight, boundsHeight);
                break;

            case ResizeHandle.SouthWest:
                left = Math.Clamp(left + deltaX, 0, right - minWidth);
                bottom = Math.Clamp(bottom + deltaY, top + minHeight, boundsHeight);
                break;

            case ResizeHandle.West:
                left = Math.Clamp(left + deltaX, 0, right - minWidth);
                break;

            case ResizeHandle.Move:
                return Move(original, deltaX, deltaY, boundsWidth, boundsHeight);

            default:
                return original;
        }

        return new LogicalRect(left, top, right - left, bottom - top);
    }
}
