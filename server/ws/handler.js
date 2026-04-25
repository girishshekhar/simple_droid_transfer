const clients = new Set()

export function addClient(socket) {
  clients.add(socket)
}

export function removeClient(socket) {
  clients.delete(socket)
}

export function broadcast(data) {
  const msg = JSON.stringify(data)
  for (const socket of clients) {
    try {
      socket.send(msg)
    } catch {
      clients.delete(socket)
    }
  }
}
