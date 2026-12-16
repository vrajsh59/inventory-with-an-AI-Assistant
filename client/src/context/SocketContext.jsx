import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext.jsx";

const SocketContext = createContext({
  socket: null,
  connected: false,
  room: null,
});

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export function SocketProvider({ children }) {
  const { token, user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState(null);

  useEffect(() => {
    if (!token || !user) {
      setSocket(null);
      setConnected(false);
      setRoom(null);
      return;
    }

    const client = io(SOCKET_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
    });

    client.on("connect", () => {
      setConnected(true);
    });

    client.on("connected", (info) => {
      setRoom(info.room);
    });

    client.on("disconnect", () => {
      setConnected(false);
    });

    setSocket(client);

    return () => {
      client.disconnect();
      setSocket(null);
      setConnected(false);
      setRoom(null);
    };
  }, [token, user]);

  return (
    <SocketContext.Provider value={{ socket, connected, room }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
