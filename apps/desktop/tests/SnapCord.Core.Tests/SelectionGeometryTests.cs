using SnapCord.Core.Geometry;

namespace SnapCord.Core.Tests;

public sealed class SelectionGeometryTests
{
    [Theory]
    [InlineData(100, 100, 400, 300, 100, 100, 300, 200)] // Top-left to bottom-right
    [InlineData(400, 300, 100, 100, 100, 100, 300, 200)] // Bottom-right to top-left
    [InlineData(400, 100, 100, 300, 100, 100, 300, 200)] // Top-right to bottom-left
    [InlineData(100, 300, 400, 100, 100, 100, 300, 200)] // Bottom-left to top-right
    public void CreateFromDrag_WorksInAllFourDirections(
        double sx, double sy, double cx, double cy,
        double ex, double ey, double ew, double eh)
    {
        LogicalRect rect = SelectionGeometry.CreateFromDrag(sx, sy, cx, cy, 1920, 1080);

        Assert.Equal(ex, rect.X);
        Assert.Equal(ey, rect.Y);
        Assert.Equal(ew, rect.Width);
        Assert.Equal(eh, rect.Height);
    }

    [Fact]
    public void Move_PreservesDimensionsAndClampsInsideBounds()
    {
        var original = new LogicalRect(100, 100, 300, 200);

        LogicalRect movedTopLeft = SelectionGeometry.Move(original, -500, -500, 1920, 1080);
        Assert.Equal(0, movedTopLeft.X);
        Assert.Equal(0, movedTopLeft.Y);
        Assert.Equal(300, movedTopLeft.Width);
        Assert.Equal(200, movedTopLeft.Height);

        LogicalRect movedBottomRight = SelectionGeometry.Move(original, 5000, 5000, 1920, 1080);
        Assert.Equal(1620, movedBottomRight.X);
        Assert.Equal(880, movedBottomRight.Y);
        Assert.Equal(300, movedBottomRight.Width);
        Assert.Equal(200, movedBottomRight.Height);
    }

    [Theory]
    [InlineData(ResizeHandle.NorthWest, -20, -30, 80, 70, 320, 230)]
    [InlineData(ResizeHandle.North,     50,  -30, 100, 70, 300, 230)]
    [InlineData(ResizeHandle.NorthEast, 40,  -20, 100, 80, 340, 220)]
    [InlineData(ResizeHandle.East,      40,  99,  100, 100, 340, 200)]
    [InlineData(ResizeHandle.SouthEast, 40,  50,  100, 100, 340, 250)]
    [InlineData(ResizeHandle.South,     99,  50,  100, 100, 300, 250)]
    [InlineData(ResizeHandle.SouthWest, -25, 50,  75,  100, 325, 250)]
    [InlineData(ResizeHandle.West,      -25, 99,  75,  100, 325, 200)]
    public void Resize_SupportsAllEightHandles(
        ResizeHandle handle,
        double dx, double dy,
        double ex, double ey, double ew, double eh)
    {
        var original = new LogicalRect(100, 100, 300, 200);

        LogicalRect resized = SelectionGeometry.Resize(original, handle, dx, dy, 1920, 1080, 16, 16);

        Assert.Equal(ex, resized.X);
        Assert.Equal(ey, resized.Y);
        Assert.Equal(ew, resized.Width);
        Assert.Equal(eh, resized.Height);
    }

    [Fact]
    public void Resize_EnforcesMinimumDimensions()
    {
        var original = new LogicalRect(100, 100, 100, 100);

        LogicalRect shrunk = SelectionGeometry.Resize(
            original, ResizeHandle.SouthEast, -500, -500, 1920, 1080, 16, 16);

        Assert.Equal(16, shrunk.Width);
        Assert.Equal(16, shrunk.Height);
    }
}
