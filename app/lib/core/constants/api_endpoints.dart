import 'package:flutter/foundation.dart';

abstract class ApiEndpoints {
  static const String _envApiUrl = String.fromEnvironment('API_URL');
  static const String _envSocketUrl = String.fromEnvironment('SOCKET_URL');
  // Dominio del Worker de Cloudflare (p. ej. https://creathorx.tu-subdominio.workers.dev).
  static const String _envPublicUrl = String.fromEnvironment('PUBLIC_URL');

  /// Servidor de WordHive. En la web es el mismo dominio desde el que se abrió
  /// el juego (landing, juego y backend viven juntos en Cloudflare); en la APK
  /// llega por `--dart-define=PUBLIC_URL`; en debug, `wrangler dev` (puerto 8787).
  static String get serverUrl {
    if (_envPublicUrl.isNotEmpty) return _envPublicUrl.replaceAll(RegExp(r'/+$'), '');
    if (kDebugMode) {
      final isAndroid = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
      return isAndroid ? 'http://10.0.2.2:8787' : 'http://localhost:8787';
    }
    return kIsWeb ? Uri.base.origin : 'http://localhost:8787';
  }

  static String get baseUrl => _envApiUrl.isNotEmpty ? _envApiUrl : '$serverUrl/api/v1';

  // WebSocket Server URL para tiempo real
  static String get socketUrl => _envSocketUrl.isNotEmpty ? _envSocketUrl : serverUrl;

  // Autenticación
  static const String register = '/auth/register';
  static const String login = '/auth/login';
  static const String guest = '/auth/guest';
  static const String forgotPin = '/auth/forgot-pin';
  static const String resetPin = '/auth/reset-pin';

  // Perfil de Usuario
  static const String me = '/users/me';
  static const String updatePin = '/users/me/pin';

  // Catálogo de Sopas (Épica 2)
  static const String wordSearches = '/word-searches';
  static const String categories = '/categories';

  // Salas Multijugador (Épica 4)
  static const String rooms = '/rooms';

  // Ecosistema Social y Notificaciones (Épica 5)
  static const String friends = '/friends';
  static const String friendsSearch = '/friends/search';
  static const String friendRequests = '/friends/requests';
  static String friendRequest(String requestId) => '/friends/requests/$requestId';
  static String friend(String userId) => '/friends/$userId';
  static String inviteFriend(String userId) => '/friends/$userId/invite';
  static const String notifications = '/notifications';
  static const String notificationsReadAll = '/notifications/read-all';
  static String notificationRead(String id) => '/notifications/$id/read';
  static const String pushDevices = '/notifications/devices';

  // Juegos y La Batalla Más Temida (módulo aparte, socket en `/battle`)
  static const String games = '/games';
  static const String battleCatalog = '/battle/catalog';
  static const String battleRecommendation = '/battle/recommendation';
  static const String battleRooms = '/battle/rooms';
}
