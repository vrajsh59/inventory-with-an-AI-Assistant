import { Server } from "socket.io";
import { authenticateToken } from "../middleware/auth.js";

let ioInstance = null;

/**
 * Returns the Socket.io room name for a tenant organization.
 */
export function getOrgRoom(organizationId) {
  return `org:${organizationId.toString()}`;
}

/**
 * Initializes Socket.io on the HTTP server with JWT handshake authentication
 * and strict per-organization room assignment.
 */
export function initSocketServer(httpServer, clientOrigin) {
  const io = new Server(httpServer, {
    cors: {
      origin: clientOrigin === "*" ? true : clientOrigin.split(",").map((s) => s.trim()),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization || "";
      const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
      const token = socket.handshake.auth?.token || bearerToken;

      const user = await authenticateToken(token);
      if (!user) {
        return next(new Error("Unauthorized: invalid or missing token"));
      }

      socket.data.user = user;
      return next();
    } catch {
      return next(new Error("Unauthorized: invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    const { organizationId, userId, name, role } = socket.data.user;
    const room = getOrgRoom(organizationId);
    socket.join(room);

    socket.emit("connected", {
      room,
      userId: userId.toString(),
      organizationId: organizationId.toString(),
      name,
      role,
    });
  });

  ioInstance = io;
  return io;
}

/**
 * Emits a real-time event exclusively to members of a single organization room.
 */
export function emitToOrg(organizationId, event, payload) {
  if (!ioInstance || !organizationId) {
    return;
  }
  ioInstance.to(getOrgRoom(organizationId)).emit(event, payload);
}

/**
 * Allows tests or graceful shutdown hooks to access or clear the Socket.io instance.
 */
export function getSocketServer() {
  return ioInstance;
}
