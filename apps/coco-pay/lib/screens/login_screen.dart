import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../api/api_client.dart';
import '../auth/session.dart';
import '../setup/device.dart' show localPhone;
import '../theme/coco_theme.dart';
import '../widgets/app_header.dart';
import '../widgets/appear.dart';
import '../widgets/contact_links.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/coco_sheet.dart';

/// Sign-in with the same mobile number and password as the dashboard. Errors show under their field; the
/// result (signing in, then success) shows in the bottom sheet.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.session});
  final Session session;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  final _password = TextEditingController();
  String? _phoneError, _passwordError;
  bool _hidden = true, _busy = false;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  bool _validate() {
    final phone = localPhone(_phone.text);
    setState(() {
      _phoneError = _phone.text.trim().isEmpty
          ? 'اكتب رقم الموبايل.'
          : (!RegExp(r'^01[0125][0-9]{8}$').hasMatch(phone)
              ? 'رقم الهاتف غير صحيح. رقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015.'
              : null);
      _passwordError = _password.text.isEmpty ? 'اكتب كلمة المرور.' : null;
    });
    return _phoneError == null && _passwordError == null;
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (_busy || !_validate()) return;
    setState(() => _busy = true);
    final nav = Navigator.of(context);
    // One sheet for the whole sign-in: "signing in" turns into "signed in" (or the error) in place.
    final sheet = ValueNotifier(const CocoSheet(tone: SheetTone.progress, title: 'جارٍ تسجيل الدخول', message: 'يتم التحقق من بيانات حسابك في المنصة.'));
    showLiveSheet(context, sheet);
    try {
      await widget.session.signIn(localPhone(_phone.text), _password.text);
      sheet.value = const CocoSheet(tone: SheetTone.success, title: 'تم تسجيل الدخول', message: 'أصبح هذا الهاتف مرتبطًا بمتجرك.');
      await Future<void>.delayed(const Duration(milliseconds: 1200));
      nav.pop();
      widget.session.enter();
    } catch (e) {
      // A phone-side failure (secure storage, the device channel) is not an API answer: it
      // still ends the progress sheet with a message instead of leaving it spinning.
      if (e is! ApiError) {
        sheet.value = const CocoSheet(tone: SheetTone.error, title: 'تعذّر تسجيل الدخول', message: 'حدث خطأ غير متوقع. حاول مرة أخرى.', action: 'حسنًا');
        return;
      }
      if (!mounted) return;
      final fieldError = e.code == 'invalid_credentials' || e.fields.isNotEmpty;
      setState(() {
        _phoneError = e.fields['phone'];
        _passwordError = e.fields['password'] ?? (e.code == 'invalid_credentials' ? e.message : null);
      });
      if (fieldError) {
        nav.pop(); // the message shows under its field
      } else {
        sheet.value = CocoSheet(tone: SheetTone.error, title: 'تعذّر تسجيل الدخول', message: e.message, action: 'حسنًا');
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
              decoration: BoxDecoration(color: CocoColors.brand, borderRadius: BorderRadius.circular(CocoRadius.surface)),
              child: const Icon(LucideIcons.walletCards, color: Colors.white, size: 34),
            ),
          ),
          const SizedBox(height: 18),
          const BrandName(size: 26),
          const SizedBox(height: 6),
          const Text('تطبيق تأكيد التحويلات التابع لمنصة CoCo Orders', textAlign: TextAlign.center, style: TextStyle(color: CocoColors.text2, fontSize: 15)),
          const SizedBox(height: 32),
          // Straight on the page background, without a card around it (owner, 2026-11-26).
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('تسجيل الدخول', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w400)),
              const SizedBox(height: 4),
              const Text('استخدم بيانات حسابك نفسها في لوحة تحكم المنصة.', style: TextStyle(color: CocoColors.text2, fontSize: 13)),
              const SizedBox(height: 20),
              const _Label('رقم الموبايل'),
              TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                style: const TextStyle(fontSize: 14),
                // Keeps the field and the button under it above the keyboard (owner, 2026-11-26).
                scrollPadding: const EdgeInsets.only(bottom: 180),
                autofillHints: const [AutofillHints.telephoneNumber],
                textInputAction: TextInputAction.next,
                onChanged: (_) => _phoneError == null ? null : setState(() => _phoneError = null),
                decoration: InputDecoration(
                  hintText: '01012345678',
                  errorText: _phoneError,
                  prefixIcon: const Icon(LucideIcons.smartphone, size: 18, color: CocoColors.muted),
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
                  prefixIcon: const Icon(LucideIcons.lock, size: 18, color: CocoColors.muted),
                  suffixIcon: IconButton(
                    tooltip: _hidden ? 'إظهار كلمة المرور' : 'إخفاء كلمة المرور',
                    onPressed: () => setState(() => _hidden = !_hidden),
                    icon: Icon(_hidden ? LucideIcons.eye : LucideIcons.eyeOff, size: 18, color: CocoColors.muted),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: _busy ? const DotsSpinner() : const Text('تسجيل الدخول'),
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
      Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400)));
}
