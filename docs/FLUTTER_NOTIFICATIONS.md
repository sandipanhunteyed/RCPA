# Flutter Notification Preparation

This repository does not currently contain the separate Flutter mobile app codebase, so the Flutter-side implementation could not be patched directly here.

What is ready in the backend for mobile:

- `GET /api/notifications`
- `GET /api/notifications/unread-count`
- `POST /api/notifications/{notification_id}/read`
- `POST /api/notifications/read-all`
- `DELETE /api/notifications/{notification_id}`
- `GET /api/notification-preferences`
- `PUT /api/notification-preferences`
- `POST /api/mobile/device-tokens`
- `DELETE /api/mobile/device-tokens/{token_id}`

Recommended Flutter implementation pieces:

1. Notification repository
- fetch notifications list with pagination
- fetch unread count
- mark one read
- mark all read
- delete notification
- fetch/update preferences
- register/remove device tokens

2. Screens
- notification list screen
- unread badge on app shell
- notification preferences screen

3. Deep linking
- route `action_url` values into app navigation
- keep URLs relative and map them to mobile routes safely

4. Push abstraction
- create an interface for device-token registration and push handling
- do not hardcode any Firebase secrets

Firebase Cloud Messaging TODO:
- add `google-services.json` for Android
- add `GoogleService-Info.plist` for iOS
- implement token refresh callback
- add background message handler
- map push payload to the same notification/deep-link model as in-app notifications

Suggested token payload fields to register:
- `token`
- `platform`
- `device_name`

Worker note:
- push delivery is outbox-driven on the backend
- until an actual push adapter is configured, push outbox items will not be marked as falsely sent
