import 'dart:async';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../api/api_client.dart';
import '../auth/session.dart';
import '../theme/coco_theme.dart';
import '../widgets/coco_sheet.dart';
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

  showCocoSheet<void>(context, const CocoSheet(tone: SheetTone.progress, title: 'جارٍ قراءة الشرائح', message: 'ومطابقتها مع أرقام المحافظ في إعدادات الدفع.'));
  final (List<WalletNumber>, List<SimCard>) read;
  try {
    read = await (fetchWalletNumbers(session.api), Device.sims()).wait;
  } on ParallelWaitError catch (e) {
    nav.pop();
    final AsyncError? api = (e.errors as (AsyncError?, AsyncError?)).$1;
    final cause = api?.error;
    if (context.mounted) _error(context, api == null ? 'تعذّرت قراءة شرائح الهاتف' : 'تعذّر جلب أرقام المحافظ', cause is ApiError ? cause.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');
    return;
  }
  nav.pop();
  if (!context.mounted) return;

  final (wallets, sims) = read;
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
      : await showCocoSheet<SimCard>(
          context,
          CocoSheet(
            tone: SheetTone.info,
            icon: LucideIcons.smartphone,
            title: 'اختر شريحة الاستلام',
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

  // The SIM's own number when it is one of the store's; otherwise the merchant chooses: from all of
  // them when the SIM does not store its number, or from the InstaPay addresses when it does.
  var wallet = wallets.where((w) => w.number == sim.number).firstOrNull;
  if (wallet == null) {
    final choices = sim.number.isEmpty ? wallets : wallets.where((w) => !w.number.startsWith('01')).toList();
    if (choices.isEmpty) {
      _error(context, 'الرقم غير مضاف في إعدادات الدفع', 'رقم الشريحة ${sim.number} ليس من أرقام المحافظ في المتجر. أضفه من لوحة التحكم أو اختر الشريحة الأخرى.');
      return;
    }
    wallet = await showCocoSheet<WalletNumber>(
      context,
      CocoSheet(
        tone: SheetTone.info,
        icon: LucideIcons.wallet,
        title: 'ما الحساب المرتبط بهذه الشريحة؟',
        message: 'اختر رقم المحفظة أو عنوان انستا باي من إعدادات الدفع.',
        body: Column(children: [
          for (final w in choices)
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
  showCocoSheet<void>(context, const CocoSheet(tone: SheetTone.success, title: 'تم اختيار شريحة الاستلام', message: 'تُقرأ رسائل التحويلات التي تصل على هذه الشريحة.'), dismissible: false);
  await Future<void>.delayed(const Duration(milliseconds: 1200));
  if (nav.canPop()) nav.pop();
}

/// Asks for the phone permission (SIM cards and their numbers); explains and opens the settings
/// when it was refused for good.
Future<bool> _phonePermission(BuildContext context) async {
  final status = await Permission.phone.request();
  if (status.isGranted) return true;
  if (!context.mounted) return false;
  final open = await showCocoSheet<bool>(
    context,
    const CocoSheet(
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
    showCocoSheet<void>(context, CocoSheet(tone: tone, title: title, message: message, action: 'حسنًا'));

/// One choice in a sheet: an icon box, a title and a short line, with a check when it is the
/// current choice. [titleIsData] keeps user data (a phone number) as typed.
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
          color: selected ? CocoColors.brandLight : CocoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(CocoRadius.container),
            side: BorderSide(color: selected ? CocoColors.brand : CocoColors.border, width: selected ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.container)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(color: CocoColors.surface2, borderRadius: BorderRadius.circular(CocoRadius.icon)),
                  child: Icon(icon, size: 20, color: CocoColors.text),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    titleIsData
                        ? Text(title, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400))
                        : Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
                    if (detail.isNotEmpty) Text(detail, style: const TextStyle(fontSize: 13, color: CocoColors.text2)),
                  ]),
                ),
                if (selected) const Icon(LucideIcons.circleCheck, color: CocoColors.brand, size: 22),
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
  final action = await showCocoSheet<Object>(
    context,
    CocoSheet(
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
    final yes = await showCocoSheet<bool>(
      context,
      CocoSheet(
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
