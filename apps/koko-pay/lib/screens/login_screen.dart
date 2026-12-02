import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../api/api_client.dart';
import '../auth/session.dart';
import '../theme/koko_theme.dart';
import '../text/tatweel.dart';
import '../widgets/app_header.dart';
import '../widgets/appear.dart';
import '../widgets/contact_links.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/koko_sheet.dart';

/// Sign-in with the same email and password as the dashboard. Errors show under their field; the
/// result (signing in, then success) shows in the bottom sheet.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.session});
  final Session session;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  String? _emailError, _passwordError;
  bool _hidden = true, _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  bool _validate() {
    final email = _email.text.trim();
    setState(() {
      _emailError = email.isEmpty
          ? 'اكتب البريد الإلكتروني.'
          : (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email) ? 'البريد الإلكتروني غير صحيح.' : null);
      _passwordError = _password.text.isEmpty ? 'اكتب كلمة المرور.' : null;
    });
    return _emailError == null && _passwordError == null;
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (_busy || !_validate()) return;
    setState(() => _busy = true);
    final nav = Navigator.of(context);
    // One sheet for the whole sign-in: "signing in" turns into "signed in" (or the error) in place.
    final sheet = ValueNotifier(const KokoSheet(tone: SheetTone.progress, title: 'جارٍ تسجيل الدخول', message: 'يتم التحقق من بيانات حسابك في المنصة.'));
    showLiveSheet(context, sheet);
    try {
      await widget.session.signIn(_email.text, _password.text);
      sheet.value = const KokoSheet(tone: SheetTone.success, title: 'تم تسجيل الدخول', message: 'أصبح هذا الهاتف مرتبطًا بمتجرك.');
      await Future<void>.delayed(const Duration(milliseconds: 1200));
      nav.pop();
      widget.session.enter();
    } on ApiError catch (e) {
      if (!mounted) return;
      final fieldError = e.code == 'invalid_credentials' || e.fields.isNotEmpty;
      setState(() {
        _emailError = e.fields['email'];
        _passwordError = e.fields['password'] ?? (e.code == 'invalid_credentials' ? e.message : null);
      });
      if (fieldError) {
        nav.pop(); // the message shows under its field
      } else {
        sheet.value = KokoSheet(tone: SheetTone.error, title: 'تعذّر تسجيل الدخول', message: e.message, action: 'حسنًا');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Appear(child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 48, 20, 24),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          children: [
          Center(
            child: Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(color: KokoColors.brand, borderRadius: BorderRadius.circular(KokoRadius.surface)),
              child: const Icon(LucideIcons.walletCards, color: Colors.white, size: 34),
            ),
          ),
          const SizedBox(height: 18),
          const BrandName(size: 26),
          const SizedBox(height: 6),
          const KText('تطبيق تأكيد التحويلات التابع لمنصة CoCo Orders', textAlign: TextAlign.center, style: TextStyle(color: KokoColors.text2, fontSize: 15)),
          const SizedBox(height: 32),
          // Straight on the page background, without a card around it (owner, 2026-11-26).
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const KText('تسجيل الدخول', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w400)),
              const SizedBox(height: 4),
              const KText('استخدم بيانات حسابك نفسها في لوحة تحكم المنصة.', style: TextStyle(color: KokoColors.text2, fontSize: 13)),
              const SizedBox(height: 20),
              const _Label('البريد الإلكتروني'),
              TextField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                textDirection: TextDirection.ltr,
                style: const TextStyle(fontSize: 14),
                // Keeps the field and the button under it above the keyboard (owner, 2026-11-26).
                scrollPadding: const EdgeInsets.only(bottom: 180),
                autofillHints: const [AutofillHints.email],
                textInputAction: TextInputAction.next,
                onChanged: (_) => _emailError == null ? null : setState(() => _emailError = null),
                decoration: InputDecoration(
                  hintText: 'name@example.com',
                  errorText: _emailError,
                  prefixIcon: const Icon(LucideIcons.mail, size: 18, color: KokoColors.muted),
                ),
              ),
              const SizedBox(height: 16),
              const _Label('كلمة المرور'),
              TextField(
                controller: _password,
                obscureText: _hidden,
                textDirection: TextDirection.ltr,
                style: const TextStyle(fontSize: 14),
                // Keeps the field and the button under it above the keyboard (owner, 2026-11-26).
                scrollPadding: const EdgeInsets.only(bottom: 180),
                autofillHints: const [AutofillHints.password],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                onChanged: (_) => _passwordError == null ? null : setState(() => _passwordError = null),
                decoration: InputDecoration(
                  errorText: _passwordError,
                  prefixIcon: const Icon(LucideIcons.lock, size: 18, color: KokoColors.muted),
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _hidden = !_hidden),
                    icon: Icon(_hidden ? LucideIcons.eye : LucideIcons.eyeOff, size: 18, color: KokoColors.muted),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: _busy ? const DotsSpinner() : const KText('تسجيل الدخول'),
              ),
          ]),
          const SizedBox(height: 36),
          const ContactLinks(),
        ]),
      )),
    );
  }
}

class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;
  @override
  Widget build(BuildContext context) =>
      Padding(padding: const EdgeInsets.only(bottom: 8), child: KText(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400)));
}
