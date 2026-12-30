import json
from typing import Dict, Set
from fastapi import WebSocket


class ConnectionManager:
    """Owner-isolated WebSocket manager for live upload, processing, and search updates."""

    def __init__(self):
        # Map organizer user_id -> set of active admin WebSockets
        self.admin_connections: Dict[str, Set[WebSocket]] = {}
        # Map event_id -> set of active event-scoped WebSockets (authenticated owner only)
        self.event_connections: Dict[str, Set[WebSocket]] = {}

    async def connect_admin(self, user_id: str, websocket: WebSocket):
        await websocket.accept()
        self.admin_connections.setdefault(user_id, set()).add(websocket)

    def disconnect_admin(self, user_id: str, websocket: WebSocket):
        conns = self.admin_connections.get(user_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self.admin_connections.pop(user_id, None)

    async def connect_event(self, event_id: str, websocket: WebSocket):
        await websocket.accept()
        self.event_connections.setdefault(event_id, set()).add(websocket)

    def disconnect_event(self, event_id: str, websocket: WebSocket):
        conns = self.event_connections.get(event_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self.event_connections.pop(event_id, None)

    async def broadcast_admin(self, owner_id: str, payload: dict):
        """Send event notification strictly to the owning organizer's dashboard connections."""
        dead = []
        message = json.dumps(payload)
        for ws in list(self.admin_connections.get(owner_id, set())):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_admin(owner_id, ws)

    async def broadcast_event(self, event_id: str, payload: dict, owner_id: str | None = None):
        dead = []
        message = json.dumps(payload)
        for ws in list(self.event_connections.get(event_id, set())):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_event(event_id, ws)
        if owner_id:
            await self.broadcast_admin(owner_id, payload)


ws_manager = ConnectionManager()
