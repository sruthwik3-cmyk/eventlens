import json
from typing import Dict, Set
from fastapi import WebSocket


class ConnectionManager:
    """Real WebSocket manager for live upload, processing, and search updates."""

    def __init__(self):
        self.admin_connections: Set[WebSocket] = set()
        self.event_connections: Dict[str, Set[WebSocket]] = {}

    async def connect_admin(self, websocket: WebSocket):
        await websocket.accept()
        self.admin_connections.add(websocket)

    def disconnect_admin(self, websocket: WebSocket):
        self.admin_connections.discard(websocket)

    async def connect_event(self, event_id: str, websocket: WebSocket):
        await websocket.accept()
        self.event_connections.setdefault(event_id, set()).add(websocket)

    def disconnect_event(self, event_id: str, websocket: WebSocket):
        conns = self.event_connections.get(event_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self.event_connections.pop(event_id, None)

    async def broadcast_admin(self, payload: dict):
        dead = []
        message = json.dumps(payload)
        for ws in list(self.admin_connections):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_admin(ws)

    async def broadcast_event(self, event_id: str, payload: dict):
        dead = []
        message = json.dumps(payload)
        for ws in list(self.event_connections.get(event_id, set())):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_event(event_id, ws)
        # Also mirror to admin listeners
        await self.broadcast_admin(payload)


ws_manager = ConnectionManager()
