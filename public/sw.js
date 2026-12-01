// Snoti 웹 푸시 서비스워커. 오프라인 캐싱 등은 다루지 않고, 딱 두 가지만 한다:
// 1) 서버가 보낸 푸시를 받아서 알림으로 띄운다
// 2) 그 알림을 누르면 앱을 열거나(이미 열려 있으면) 포커스한다
// 안드로이드 "알림창에 오늘 일정"(sendStatusCards.ts)은 tag가 같은 알림을 소리 없이(silent) 바꿔 끼워서
// 알림창에 하나가 계속 떠 있는 것처럼 보이게 하고(sticky), 눌러도 닫지 않는다.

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
      data: { url: payload.url, sticky: payload.sticky === true },
      ...(payload.tag ? { tag: payload.tag, renotify: false } : {}),
      ...(payload.silent ? { silent: true } : {}),
      ...(payload.sticky ? { requireInteraction: true } : {}),
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  if (!event.notification.data?.sticky) event.notification.close();
  const targetUrl = event.notification.data?.url ?? "/notifications";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      // 앱이 다른 화면에 열려 있으면 새 창을 띄우지 않고 그 창을 알림이 가리키는 화면(예: 집중 모드)으로 옮긴다.
      const openClient = clientList.find((client) => "navigate" in client);
      if (openClient) {
        return openClient.navigate(targetUrl).then((client) => (client ?? openClient).focus());
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
