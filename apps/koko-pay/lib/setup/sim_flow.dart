import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../api/api_client.dart';
import '../auth/session.dart';
import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import '../widgets/koko_sheet.dart';
import 'device.dart';
import 'setup_store.dart';

/// Choosing the wallet SIM (owner, 2026-11-26): the phone's SIM cards are listed, the merchant picks
/// the one that holds the wallet, and it is matched to the wallet numbers in the store's payment
/// settings. When the SIM does not store its number (common in Egypt) the merchant picks it from
/// those wallet numbers. Every step is a bottom sheet.
Future<void> pickWalletSim(BuildContext context, Session session, SetupStore setup) async {
  final nav = Navigator.of(context);
  if (!await _phonePermission(context)) return;
  if (!context.mounted) return;

  showKokoSheet<void>(context, const KokoSheet(tone: SheetTone.progress, title: 'جارٍ قراءة الشرائح', message: 'ومطابقتها مع أرقام المحافظ في إعدادات الدفع.'));
  final simsFuture = Device.sims();
  final List<WalletNumber> wallets;
  try {
    wallets = await fetchWalletNumbers(session.api);
  } catch (e) {
    nav.pop();
    if (context.mounted) _error(context, 'تعذّر جلب أرقام المحافظ', e is ApiError ? e.message : 'حدث خطأ غير متوقع.');
    return;
  }
  final sims = await simsFuture;
  nav.pop();
  if (!context.mounted) return;

  if (wallets.isEmpty) {
    _error(context, 'لا توجد أرقام محافظ', 'أضف رقم المحفظة من لوحة التحكم في طرق الدفع (فودافون كاش أو غيرها)، ثم حاول مرة أخرى.', tone: SheetTone.info);
    return;
  }
  if (sims.isEmpty) {
    _error(context, 'لا توجد شريحة', 'لم يُعثر على شريحة نشطة في هذا الهاتف.');
    return;
  }

  final sim = sims.length == 1
      ? sims.first
      : await showKokoSheet<SimCard>(
          context,
          KokoSheet(
            tone: SheetTone.info,
            icon: LucideIcons.smartphone,
            title: 'اختر شريحة المحفظة',
            message: 'الشريحة التي تصلها رسائل استلام التحويلات.',
            body: Column(children: [
              for (final s in sims)
                ChoiceTile(
                  icon: LucideIcons.smartphone,
                  title: 'شريحة ${s.slot}',
                  detail: [s.carrier, s.number].where((x) => x.isNotEmpty).join('  '),
                  selected: setup.sims.any((x) => x.subId == s.subId),
                  onTap: () => Navigator.of(context).pop(s),
                ),
            ]),
          ),
        );
  if (sim == null || !context.mounted) return;

  WalletNumber? wallet;
  if (sim.number.isNotEmpty) {
    wallet = wallets.where((w) => w.number == sim.number).firstOrNull;
    if (wallet == null) {
      _error(context, 'الرقم غير مضاف في إعدادات الدفع', 'رقم الشريحة ${sim.number} ليس من أرقام المحافظ في المتجر. أضفه من لوحة التحكم أو اختر الشريحة الأخرى.');
      return;
    }
  } else {
    wallet = await showKokoSheet<WalletNumber>(
      context,
      KokoSheet(
        tone: SheetTone.info,
        icon: LucideIcons.wallet,
        title: 'ما رقم هذه الشريحة؟',
        message: 'الشريحة لا تحفظ رقمها، فاختره من أرقام المحافظ في إعدادات الدفع.',
        body: Column(children: [
          for (final w in wallets)
            ChoiceTile(
              icon: LucideIcons.wallet,
              title: w.number,
              titleIsData: true,
              detail: w.app,
              selected: setup.sims.any((x) => x.number == w.number),
              onTap: () => Navigator.of(context).pop(w),
            ),
        ]),
      ),
    );
  }
  if (wallet == null || !context.mounted) return;

  await setup.chooseSim(ChosenSim(subId: sim.subId, slot: sim.slot, carrier: sim.carrier, number: wallet.number, app: wallet.app, appId: wallet.appId));
  if (!context.mounted) return;
  showKokoSheet<void>(context, const KokoSheet(tone: SheetTone.success, title: 'تم اختيار شريحة المحفظة', message: 'تُقرأ رسائل التحويلات التي تصل على هذه الشريحة.'));
  await Future<void>.delayed(const Duration(milliseconds: 1200));
  if (nav.canPop()) nav.pop();
}

/// Asks for the phone permission (SIM cards and their numbers); explains and opens the settings
/// when it was refused for good.
Future<bool> _phonePermission(BuildContext context) async {
  final status = await Permission.phone.request();
  if (status.isGranted) return true;
  if (!context.mounted) return false;
  final open = await showKokoSheet<bool>(
    context,
    const KokoSheet(
      tone: SheetTone.error,
      icon: LucideIcons.shieldAlert,
      title: 'إذن الهاتف مطلوب',
      message: 'يحتاج التطبيق هذا الإذن ليعرض شرائح الهاتف وأرقامها فقط.',
      action: 'فتح الإعدادات',
      secondary: 'إلغاء',
    ),
  );
  if (open == true) await openAppSettings();
  return false;
}

void _error(BuildContext context, String title, String message, {SheetTone tone = SheetTone.error}) =>
    showKokoSheet<void>(context, KokoSheet(tone: tone, title: title, message: message, action: 'حسنًا'));

/// One choice in a sheet: an icon box, a title and a short line, with a check when it is the
/// current choice. [titleIsData] keeps user data (a phone number) without tatweel.
class ChoiceTile extends StatelessWidget {
  const ChoiceTile({super.key, required this.icon, required this.title, this.detail = '', this.selected = false, this.titleIsData = false, required this.onTap});
  final IconData icon;
  final String title;
  final String detail;
  final bool selected;
  final bool titleIsData;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Material(
          color: selected ? KokoColors.brandLight : KokoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(KokoRadius.container),
            side: BorderSide(color: selected ? KokoColors.brand : KokoColors.border, width: selected ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.container)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(color: KokoColors.surface2, borderRadius: BorderRadius.circular(KokoRadius.icon)),
                  child: Icon(icon, size: 20, color: KokoColors.text),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    titleIsData
                        ? Text(title, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400))
                        : KText(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
                    if (detail.isNotEmpty) Text(detail, style: const TextStyle(fontSize: 13, color: KokoColors.text2)),
                  ]),
                ),
                if (selected) const Icon(LucideIcons.circleCheck, color: KokoColors.brand, size: 22),
              ]),
            ),
          ),
        ),
      );
}

/// The wallet SIMs (owner, 2026-11-26: more than one can receive transfers). With none chosen it
/// goes straight to choosing one; otherwise a sheet lists them, each removable, with a button to
/// add another.
Future<void> manageWalletSims(BuildContext context, Session session, SetupStore setup) async {
  if (!setup.simDone) return pickWalletSim(context, session, setup);
  final action = await showKokoSheet<Object>(
    context,
    KokoSheet(
      tone: SheetTone.info,
      icon: LucideIcons.smartphone,
      title: 'شرائح المحفظة',
      message: 'تُقرأ رسائل الاستلام التي تصل على أي شريحة منها. اضغط على شريحة لإزالتها.',
      action: 'إضافة شريحة',
      secondary: 'إغلاق',
      body: Column(children: [
        for (final s in setup.sims)
          ChoiceTile(
            icon: LucideIcons.smartphone,
            title: simLabel(s),
            titleIsData: true,
            detail: s.carrier,
            selected: true,
            onTap: () => Navigator.of(context).pop(s),
          ),
      ]),
    ),
  );
  if (!context.mounted) return;
  if (action == true) return pickWalletSim(context, session, setup);
  if (action is ChosenSim) {
    final yes = await showKokoSheet<bool>(
      context,
      KokoSheet(
        tone: SheetTone.error,
        icon: LucideIcons.trash2,
        title: 'إزالة الشريحة؟',
        message: 'لن تُقرأ رسائل التحويلات التي تصل على ${simLabel(action)}.',
        action: 'إزالة',
        secondary: 'إلغاء',
      ),
    );
    if (yes == true) await setup.removeSim(action);
  }
}
