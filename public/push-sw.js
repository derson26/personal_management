/* Notificações push, carregado pelo service worker (`workbox.importScripts`). */
self.addEventListener('push', (evento) => {
  let aviso = {}
  try {
    aviso = evento.data?.json() ?? {}
  } catch {
    // aviso sem conteúdo legível: mostra o genérico
  }
  // Mostra sempre: o Safari retira a autorização a quem recebe avisos sem os mostrar.
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo || 'Personal Management', {
      body: aviso.corpo || '',
      icon: '/pwa-192x192.png',
      // Uma por conversa: a nova substitui a anterior e volta a avisar.
      tag: aviso.etiqueta || 'mensagens',
      renotify: true,
      // Uma chamada a tocar fica no ecrã até a pessoa lhe tocar.
      requireInteraction: !!aviso.chamada,
      vibrate: aviso.chamada ? [500, 250, 500, 250, 500, 250, 500] : [200, 100, 200],
      data: { url: aviso.url || '/mensagens' },
    }),
  )
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const destino = new URL(evento.notification.data?.url || '/mensagens', self.location.origin)
  if (destino.origin !== self.location.origin) return
  evento.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const aberta = janelas[0]
      if (!aberta) return self.clients.openWindow(destino.href)
      // A app muda de página sozinha (sem recarregar) ao receber isto.
      aberta.postMessage({ tipo: 'pm-abrir', caminho: destino.pathname + destino.search })
      return aberta.focus()
    })(),
  )
})
