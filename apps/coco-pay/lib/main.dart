import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'auth/session.dart';
import 'onboarding/intro_screen.dart';
import 'reader/background.dart';
import 'setup/permissions_screen.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/settings_screen.dart';
import 'reader/receipts.dart';
import 'screens/transfers_screen.dart';
import 'theme/coco_theme.dart';
import 'widgets/dots_spinner.dart';
import 'widgets/app_header.dart';
import 'widgets/appear.dart';
import 'widgets/floating_nav.dart';
import 'widgets/coco_sheet.dart';
import 'widgets/offline_banner.dart';

/// CoCo Pay: reads wallet receipts on the merchant's phone and confirms transfers automatically.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // The status bar and the bottom system bar are see-through, so they take the color of the screen
  // under them (white header, page background), with dark icons (owner, 2026-11-26).
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.dark,
    statusBarBrightness: Brightness.light,
    systemNavigationBarColor: Colors.transparent,
    systemNavigationBarIconBrightness: Brightness.dark,
    systemNavigationBarContrastEnforced: false,
  ));
  final session = Session()..restore();
  final showIntro = !await introHidden();
  runApp(CocoPayApp(session: session, showIntro: showIntro));
}

class CocoPayApp extends StatefulWidget {
  const CocoPayApp({super.key, required this.session, required this.showIntro});
  final Session session;

  /// The intro opens first unless the merchant chose "don't show again".
  final bool showIntro;

  @override
  State<CocoPayApp> createState() => _CocoPayAppState();
}

class _CocoPayAppState extends State<CocoPayApp> {
  late bool _intro = widget.showIntro;

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    return MaterialApp(
      title: 'CoCo Pay',
      debugShowCheckedModeBanner: false,
      theme: cocoTheme(),
      locale: const Locale('ar', 'EG'),
      supportedLocales: const [Locale('ar', 'EG')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: ListenableBuilder(
        listenable: session,
        builder: (_, __) {
          final Widget screen;
          final String key;
          if (_intro) {
            (screen, key) = (IntroScreen(onDone: () => setState(() => _intro = false)), 'intro');
          } else if (session.restoring) {
            (screen, key) = (const Scaffold(body: Center(child: DotsSpinner(size: 34, color: CocoColors.brand))), 'wait');
          } else if (session.signedIn) {
            (screen, key) = (AppShell(session: session), 'app');
          } else {
            (screen, key) = (LoginScreen(session: session), 'login');
          }
          return SmoothSwitcher(switchKey: key, child: screen);
        },
      ),
    );
  }
}

/// The signed-in app: three tabs under the floating bottom bar.
class AppShell extends StatefulWidget {
  const AppShell({super.key, required this.session});
  final Session session;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  int _tab = 0;
  bool _searching = false;
  // Tabs stay alive (no reload, no spinner on return) and the chosen one fades in once, quickly
  // (owner, 2026-12-04: switching blinked two or three times: out, in, then its data loading).
  late final _fade = cocoController(this, CocoMotion.fast)..value = 1;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final s = widget.session;
    s.perms.refresh();
    // Right after a sign-in the permissions page opens once (owner, 2026-11-26).
    if (s.freshSignIn) {
      s.freshSignIn = false;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) openPermissionsScreen(context, s.perms);
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _fade.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) widget.session.perms.refresh();
  }

  /// The bell: what this phone did today and what waits for the merchant.
  Future<void> _news() async {
    final log = await ReceiptLog.load();
    if (!mounted) return;
    final confirmed = log.receipts.where((r) => r.state == ReceiptState.matched && DateUtils.isSameDay(r.receivedAt.toLocal(), DateTime.now())).length;
    final review = log.receipts.where((r) => r.state == ReceiptState.failed || (r.state == ReceiptState.sent && r.suspect)).length;
    final lines = [
      if (log.unread.isNotEmpty) 'رسائل تحتاج تحديد المبلغ ورقم العملية: ${log.unread.length}',
      if (review > 0) 'تحويلات تحتاج مراجعة: $review',
      if (confirmed > 0) 'تحويلات أكدت طلبات اليوم: $confirmed',
    ];
    final open = await showCocoSheet<bool>(
      context,
      lines.isEmpty
          ? const CocoSheet(tone: SheetTone.info, icon: LucideIcons.bellOff, title: 'لا توجد إشعارات', message: 'تظهر هنا التحويلات المؤكدة والرسائل التي تحتاج تحديد النصوص.', action: 'حسنًا')
          : CocoSheet(tone: SheetTone.info, icon: LucideIcons.bell, title: 'الإشعارات', message: lines.join('\n'), action: 'عرض التحويلات', secondary: 'إغلاق'),
    );
    if (open == true && lines.isNotEmpty && mounted) setState(() => _tab = 1);
  }

  static const _items = [
    NavItem(LucideIcons.house, 'الرئيسية'),
    NavItem(LucideIcons.arrowLeftRight, 'التحويلات'),
    NavItem(LucideIcons.settings, 'الإعدادات'),
  ];

  @override
  Widget build(BuildContext context) {
    final pages = [HomeScreen(session: widget.session), TransfersScreen(setup: widget.session.setup, searching: _searching), SettingsScreen(session: widget.session)];
    return Scaffold(
      extendBody: true,
      // The white header reaches under the status bar; it keeps its own top padding.
      body: Column(children: [
          AppHeader(
            onSearch: () => setState(() {
              _searching = _tab != 1 || !_searching;
              _tab = 1;
            }),
            onNotifications: _news,
          ),
          const OfflineBanner(),
          Expanded(child: FadeTransition(opacity: CurvedAnimation(parent: _fade, curve: CocoMotion.curve), child: IndexedStack(index: _tab, children: pages))),
      ]),
      bottomNavigationBar: FloatingNav(items: _items, index: _tab, onTap: (i) {
        if (i == _tab) return;
        setState(() {
          _tab = i;
          _searching = false;
        });
        _fade.forward(from: 0);
      }),
    );
  }
}

/// The background reader's entry point, run by CocoService.kt in its own engine.
@pragma('vm:entry-point')
void backgroundMain() => runBackgroundReader();
