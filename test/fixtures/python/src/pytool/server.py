from mcp.server.fastmcp import FastMCP
mcp = FastMCP("pytool")

@mcp.tool()
def list_widgets() -> list[str]:
    return []

@mcp.tool()
async def delete_widget(name: str) -> None:
    pass
