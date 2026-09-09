// Snoti 웹 푸시 서비스워커. 오프라인 캐싱 등은 다루지 않고, 딱 두 가지만 한다:
// 1) 서버가 보낸 푸시를 받아서 알림으로 띄운다
// 2) 그 알림을 누르면 앱을 열거나(이미 열려 있으면) 포커스한다

self.addEventListener("push", (event) => {
  let payload = { title: "Snoti", body: "새 알림이 있어요", url: "/notifications" };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192x192.png",
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url ?? "/notifications";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
