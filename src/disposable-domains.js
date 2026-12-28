// Curated disposable, temporary, burner, and anonymous-relay email domain lists
// plus known disposable MX exchange hosts (defeating rotating-domain temp-mail
// services that spin up new domains pointing at the same MX server).

export const DISPOSABLE_DOMAINS = new Set([
  // Major 1-time / temporary inbox providers
  '10minutemail.com', '10minutemail.net', '10minutemail.org', '10minutemail.co.uk',
  '10minutemail.de', '10minutemail.info', '10minutemail.us', '10mail.org', '10minmail.de',
  '1secmail.com', '1secmail.org', '1secmail.net', 'wwjmp.com', 'esiix.com', 'xojxe.com',
  'yoggm.com', 'dcctb.com', 'vddaz.com', 'txcct.com', 'laafd.com', 'icznn.com', 'ezztt.com',
  'dpptd.com', 'rteet.com', 'mvrht.net', 'bheps.com', 'qiott.com', 'wuuvo.com',
  'mailinator.com', 'mailinator.net', 'mailinator.org', 'mailinator2.com', 'mailinater.com',
  'sogetthis.com', 'mailtothis.com', 'suremail.info', 'thisisnotmyrealemail.com',
  'tradermail.info', 'veryrealemail.com', 'zippymail.info', 'bobmail.info', 'chammy.info',
  'devnullmail.com', 'letthemeatspam.com', 'mailismagic.com', 'notmailinator.com',
  'reallymymail.com', 'reconmail.com', 'safetymail.info', 'sendspamhere.com',
  'guerrillamail.com', 'guerrillamail.org', 'guerrillamail.net', 'guerrillamail.biz',
  'guerrillamail.de', 'guerrillamail.info', 'guerrillamailblock.com', 'sharklasers.com',
  'grr.la', 'pokemail.net', 'spam4.me',
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'cool.fr.nf', 'jetable.fr.nf', 'courriel.fr.nf',
  'moncourrier.fr.nf', 'monemail.fr.nf', 'monmail.fr.nf', 'hide.biz.st', 'mymail.infos.st',
  'tempmail.com', 'tempmail.net', 'tempmail.org', 'tempmail.plus', 'tempmail.de',
  'tempmail.eu', 'tempmail.it', 'tempmail.us', 'tempmail.io', 'tempmail.dev', 'tempmail.co',
  'tempmail2.com', 'tempmaildemo.com', 'tempmailer.com', 'tempmailer.de', 'tempmailo.com',
  'temp-mail.org', 'temp-mail.io', 'temp-mail.ru', 'temp-mail.de', 'temp-mail.com',
  'temp-mail.net', 'tempe-mail.com', 'tempemail.biz', 'tempemail.co.za', 'tempemail.com',
  'tempemail.net', 'tempinbox.com', 'tempinbox.co.uk', 'tempail.com', 'tempomail.fr',
  'temporarily.de', 'temporarioemail.com.br', 'temporaryemail.net', 'temporaryemail.us',
  'temporaryforwarding.com', 'temporaryinbox.com', 'temporarymailaddress.com', 'tmpmail.org',
  'tmpmail.net', 'tmpeml.info', 'tmails.net', 'tmailor.com', 'tmailinator.com', 'tmail.ws',
  'trashmail.com', 'trashmail.net', 'trashmail.org', 'trashmail.de', 'trashmail.at',
  'trashmail.me', 'trashmail.io', 'trashmail.ws', 'trash-mail.com', 'trash-mail.de',
  'trash-mail.at', 'trash-amil.com', 'trash2009.com', 'trashemail.de', 'trashymail.com',
  'trashymail.net', 'mytrashmail.com',
  'throwawaymail.com', 'throwaway.email', 'throwawayemailaddress.com', 'throwam.com',
  'throam.com', 'thrott.com',
  'getnada.com', 'nada.email', 'nada.ltd', 'abyssmail.com', 'boximail.com', 'clrmail.com',
  'dropjar.com', 'getairmail.com', 'givmail.com', 'inboxbear.com', 'robot-mail.com',
  'tafmail.com', 'vomoto.com', 'zetmail.com',
  'maildrop.cc', 'dispostable.com', 'mintemail.com', 'mohmal.com', 'mohmal.im', 'mohmal.in',
  'mohmal.tech', 'fakeinbox.com', 'fakemail.net', 'fake-mail.net', 'fakemailgenerator.com',
  'emailfake.com', 'generator.email', 'emailondeck.com', 'burnermail.io', 'burner.kiwi',
  'mail.tm', 'mail.gw', 'dropmail.me', '10mail.tk', 'moakt.com', 'moakt.cc', 'moakt.ws',
  'moakt.co', 'disbox.net', 'disbox.org', 'tmail.gg', 'bareed.ws', 'tmpmail.top',
  'mailsac.com', 'inboxkitten.com', 'mailnesia.com', 'mailcatch.com', 'harakirimail.com',
  'mailpoof.com', 'byom.de', 'crazymailing.com', 'mytemp.email', 'meltmail.com',
  'spamgourmet.com', 'spamgourmet.net', 'spamgourmet.org', 'spambox.us', 'spamavert.com',
  'spambob.com', 'spambob.net', 'spambob.org', 'spambog.com', 'spambog.de', 'spambog.ru',
  'spamcannon.com', 'spamcannon.net', 'spamcero.com', 'spamcorptastic.com', 'spamcowboy.com',
  'spamday.com', 'spamex.com', 'spamfree24.org', 'spamfree24.de', 'spamfree24.eu',
  'spamherelots.com', 'spamhereplease.com', 'spamhole.com', 'spaml.com', 'spammotel.com',
  'spamobox.com', 'spamspot.com', 'spamthis.co.uk', 'spamtroll.net', 'spam.la', 'spam.su',
  'wegwerfmail.de', 'wegwerfmail.net', 'wegwerfmail.org', 'wegwerfadresse.de', 'wegwerfemail.de',
  'wegwerfemail.com', 'wegwerf-email.de', 'einrot.com', 'cuvox.de', 'dayrep.com', 'fleckens.hu',
  'gustr.com', 'jourrapide.com', 'rhyta.com', 'superrito.com', 'teleworm.us', 'armyspy.com',
  'jetable.org', 'jetable.com', 'jetable.net', 'bouncr.com', 'anonbox.net', 'deadaddress.com',
  'dodgit.com', 'e4ward.com', 'filzmail.com', 'gishpuppy.com', 'haltospam.com',
  'incognitomail.org', 'incognitomail.com', 'incognitomail.net', 'kasmail.com', 'klzlk.com',
  'koszmail.pl', 'kurzepost.de', 'lroid.com', 'mailbidon.com', 'mailblocks.com', 'mailimate.com',
  'mailmoat.com', 'mailnull.com', 'mailshell.com', 'mailzilla.com', 'mbx.cc', 'mega.zik.dj',
  'messagebeamer.de', 'mierdamail.com', 'mt2014.com', 'nepwk.com', 'nervmich.net',
  'netmails.net', 'netzidiot.de', 'no-spam.ws', 'nobulk.com', 'noclickemail.com',
  'nogmailspam.info', 'nomail.xl.cx', 'nomail2me.com', 'nospam.ze.tc', 'nospam4.us',
  'nospamfor.us', 'nowmymail.com', 'nurfuerspam.de', 'objectmail.com', 'obobbo.com',
  'oneoffemail.com', 'onewaymail.com', 'oopi.org', 'ordinaryamerican.net', 'owlpic.com',
  'pjjkp.com', 'plexolan.de', 'pookmail.com', 'proxymail.eu', 'prtnx.com',
  'putthisinyourspamdatabase.com', 'quickinbox.com', 'rcpt.at', 'recode.me', 'regbypass.com',
  'rmqkr.net', 'rppkn.com', 'rtrtr.com', 's0ny.net', 'sandelf.de', 'saynotospams.com',
  'selfdestructingmail.com', 'shiftmail.com', 'shitmail.me', 'shortmail.net', 'sibmail.com',
  'skeefmail.com', 'slaskpost.se', 'slopsbox.com', 'smellfear.com', 'snakemail.com',
  'sneakemail.com', 'sofimail.com', 'soodonims.com', 'speed.1s.fr', 'supergreatmail.com',
  'supermailer.jp', 'teewars.org', 'tempalias.com', 'thanksnospam.info', 'thankyou2010.com',
  'tyldd.com', 'uggsrock.com', 'upliftnow.com', 'venompen.com', 'viditag.com',
  'viewcastmedia.com', 'webm4il.info', 'wh4f.org', 'whyspam.me', 'willselfdestruct.com',
  'winemaven.info', 'wronghead.com', 'wuzup.net', 'xagloo.com', 'xemaps.com', 'xents.com',
  'xmaily.com', 'xoxy.net', 'yapped.net', 'yep.it', 'yogamaven.com', 'yuurok.com',
  'zehnminutenmail.de', 'zoaxe.com', 'zoemail.org', 'internxt.com', 'mailtemp.uk',
  'emltmp.com', 'tempr.email', 'discard.email', 'discardmail.com', 'discardmail.de',
  'spambog.net', '0-mail.com', '0815.ru', '0clickemail.com', '0wnd.net', '0wnd.org',
  '20minutemail.com', '20minutemail.it', '2prong.com', '30minutemail.com', '3d-painting.com',
  '4warding.com', '4warding.net', '4warding.org', '60minutemail.com', '675hosting.com',
  '6url.com', '75hosting.com', '7tags.com', '9ox.net', 'a-bc.net', 'afrobacon.com',
  'ajaxapp.net', 'amilegit.com', 'amiri.net', 'amiriindustries.com', 'anonmails.de',
  'anonymbox.com', 'antichef.com', 'antichef.net', 'antispam.de', 'baxomale.ht.cx',
  'beefmilk.com', 'binkmail.com', 'bio-muesli.net', 'bofthew.com', 'brefmail.com',
  'bsnow.net', 'bugmenot.com', 'bumpymail.com', 'casualdx.com', 'centermail.com',
  'centermail.net', 'chogmail.com', 'choicemail1.com', 'cool.fr.nf', 'correo.blogos.net',
  'cosmorph.com', 'courrieltemporaire.com', 'cubiclink.com', 'curryworld.de', 'cust.in',
  'dacoolest.com', 'dandikmail.com', 'deadspam.com', 'despam.it', 'despammed.com',
  'dfgh.net', 'digitalsanctuary.com', 'dingbone.com', 'dodgit.org', 'donemail.ru',
  'dontreg.com', 'dontsendmespam.de', 'drdrb.net', 'dump-email.info', 'dumpandjunk.com',
  'dumpmail.de', 'dumpyemail.com', 'e-mail.com', 'e-mail.org', 'email60.com',
  'emaildienst.de', 'emailias.com', 'emailigo.de', 'emailinfive.com', 'emaillime.com',
  'emailmiser.com', 'emailsensei.com', 'emailtemporario.com.br', 'emailto.de',
  'emailwarden.com', 'emailx.at.hm', 'emailxfer.com', 'emeil.in', 'emeil.ir', 'emz.net',
  'enterto.com', 'ephemail.net', 'etranquil.com', 'etranquil.net', 'etranquil.org',
  'explodemail.com', 'fakeinformation.com', 'fastacura.com', 'fastchevy.com', 'fastchrysler.com',
  'fastkawasaki.com', 'fastmazda.com', 'fastmitsubishi.com', 'fastnissan.com', 'fastsubaru.com',
  'fastsuzuki.com', 'fasttoyota.com', 'fastyamaha.com', 'fizmail.com', 'fr33mail.info',
  'frapmail.com', 'front14.org', 'fux0ringduh.com', 'garliclife.com', 'get1mail.com',
  'get2mail.fr', 'getonemail.com', 'getonemail.net', 'ghosttexter.de', 'girlsundertheinfluence.com',
  'goemailgo.com', 'gotmail.com', 'gotmail.net', 'gotmail.org', 'gotti.otherinbox.com',
  'great-host.in', 'greensloth.com', 'gsrv.co.uk', 'guerillamail.biz', 'guerillamail.com',
  'guerillamail.net', 'guerillamail.org', 'guerillamailblock.com', 'h.mintemail.com',
  'h8s.org', 'hatespam.org', 'hidemail.de', 'hochsitze.com', 'hotpop.com', 'hulapla.de',
  'ieatspam.eu', 'ieatspam.info', 'ihateyoualot.info', 'iheartspam.org', 'imails.info',
  'inbax.tk', 'inbox.si', 'inboxalias.com', 'inboxclean.com', 'inboxclean.org',
  'insorg-mail.info', 'instant-mail.de', 'ipoo.org', 'irish2me.com', 'iwi.net',
  'jnxjn.com', 'junk1e.com', 'keepmymail.com', 'killmail.com', 'killmail.net', 'klassmaster.com',
  'klassmaster.net', 'kulturbetrieb.info', 'lhsdv.com', 'lifebyfood.com', 'link2mail.net',
  'litedrop.com', 'lol.ovpn.to', 'lookugly.com', 'lopl.co.cc', 'lortemail.dk', 'lr78.com',
  'm4ilweb.info', 'maboard.com', 'mail-temporaire.fr', 'mail.by', 'mail.mezimages.net',
  'mail2rss.org', 'mail333.com', 'mail4trash.com', 'mailbucket.org', 'maildx.com',
  'maileater.com', 'mailexpire.com', 'mailfa.tk', 'mailforspam.com', 'mailfreeonline.com',
  'mailguard.me', 'mailin8r.com', 'mailinator.gq', 'mailincubator.com', 'mailme.ir',
  'mailme.lv', 'mailmetrash.com', 'mailnator.com', 'mailpick.biz', 'mailrock.biz',
  'mailscrap.com', 'mailsiphon.com', 'mailslite.com', 'mailtemp.info', 'mailtome.de',
  'mailtrash.net', 'mailtv.net', 'mailtv.tv', 'mailzilla.org', 'makemetheking.com',
  'manybrain.com', 'meinspamschutz.de', 'mfsa.ru', 'mintemail.com', 'mjukglass.nu',
  'mobi.web.id', 'moburl.com', 'monumentmail.com', 'msa.minsmail.com', 'mt2009.com',
  'mx0.wwwnew.eu', 'mycleaninbox.net', 'mypartyclip.de', 'myphantomemail.com', 'myspaceinc.com',
  'myspaceinc.net', 'myspaceinc.org', 'myspacepimpedup.com', 'myspamless.com', 'mytempemail.com',
  'no-spam.ws', 'nobuma.com', 'nospamthanks.info', 'notsharingmy.info', 'nowhere.org',
  'nwldx.com', 'odaymail.com', 'odnorazovoe.ru', 'one-time.email', 'onlatedotcom.info',
  'online.ms', 'opayq.com', 'otherinbox.com', 'ourklips.com', 'outlawspam.com', 'ovpn.to',
  'pancakemail.com', 'pimpedupmyspace.com', 'pjjkp.com', 'politikerclub.de', 'poofy.org',
  'privacy.net', 'privy-mail.com', 'privymail.de', 'punkass.com', 'qq.com.invalid',
  'quickemail.info', 'radiku.ye.vc', 'rcpt.at', 'rejectmail.com', 'rklips.com', 'rppkn.com',
  'rtrtr.com', 's0ny.net', 'safe-mail.net', 'sharklasers.com', 'shieldemail.com',
  'shortmail.net', 'sibmail.com', 'sinnlos-mail.de', 'slapsfromlastnight.com', 'slushmail.com',
  'smashmail.de', 'smellfear.com', 'snkmail.com', 'sofimail.com', 'sogetthis.com',
  'solvemail.info', 'soodonims.com', 'spam.la', 'spamavert.com', 'spambob.com', 'spambog.com',
  'spambox.info', 'spambox.irishspringrealty.com', 'spambox.us', 'spamcannon.com',
  'spamcon.org', 'spamcorptastic.com', 'spamcowboy.com', 'spamcowboy.net', 'spamcowboy.org',
  'spamday.com', 'spamex.com', 'spamfree.eu', 'spamfree24.com', 'spamfree24.de', 'spamfree24.eu',
  'spamfree24.info', 'spamfree24.net', 'spamfree24.org', 'spamgoes.in', 'spamgourmet.com',
  'spamherelots.com', 'spamhereplease.com', 'spamhole.com', 'spamify.com', 'spaminator.de',
  'spamkill.info', 'spaml.com', 'spaml.de', 'spammotel.com', 'spamobox.com', 'spamoff.de',
  'spamslicer.com', 'spamspot.com', 'spamthis.co.uk', 'spamthisplease.com', 'spamtrail.com',
  'spamtroll.net', 'speed.1s.fr', 'spoofmail.de', 'stuffmail.de', 'super-auswahl.de',
  'supergreatmail.com', 'supermailer.jp', 'superrito.com', 'superstachel.de', 'suremail.info',
  'talkinator.com', 'teewars.org', 'teleworm.com', 'teleworm.us', 'temp-mail.org',
  'temp-mail.ru', 'tempalias.com', 'tempe-mail.com', 'tempemail.biz', 'tempemail.co.za',
  'tempemail.com', 'tempemail.net', 'tempinbox.co.uk', 'tempinbox.com', 'tempmail.eu',
  'tempmail.it', 'tempmail2.com', 'tempmaildemo.com', 'tempmailer.com', 'tempmailer.de',
  'tempomail.fr', 'temporarily.de', 'temporarioemail.com.br', 'temporaryemail.net',
  'temporaryforwarding.com', 'temporaryinbox.com', 'temporarymailaddress.com', 'tempthe.net',
  'thankyou2010.com', 'thc.st', 'thelimestones.com', 'thisisnotmyrealemail.com', 'thismail.net',
  'throwawayemailaddress.com', 'tilien.com', 'tittbit.in', 'tizi.com', 'tmailinator.com',
  'toomail.biz', 'topranklist.de', 'tradermail.info', 'trash-amil.com', 'trash-mail.at',
  'trash-mail.com', 'trash-mail.de', 'trash2009.com', 'trashdevil.com', 'trashemail.de',
  'trashmail.at', 'trashmail.com', 'trashmail.de', 'trashmail.me', 'trashmail.net',
  'trashmail.org', 'trashmail.ws', 'trashmailer.com', 'trashymail.com', 'trashymail.net',
  'trbvm.com', 'trbvn.com', 'trickmail.net', 'trillianpro.com', 'tryalert.com', 'turual.com',
  'twinmail.de', 'tyldd.com', 'uggsrock.com', 'umail.net', 'uroid.com', 'us.af',
  'venompen.com', 'veryrealemail.com', 'viditag.com', 'viewcastmedia.com', 'viewcastmedia.net',
  'viewcastmedia.org', 'vomoto.com', 'vpn.st', 'vsimcard.com', 'vubby.com', 'wasteland.rfc822.org',
  'webemail.me', 'webm4il.info', 'weg-werf-email.de', 'wegwerf-emails.de', 'wegwerfadresse.de',
  'wegwerfemail.com', 'wegwerfemail.de', 'wegwerfmail.de', 'wegwerfmail.net', 'wegwerfmail.org',
  'wetrainbayarea.com', 'wetrainbayarea.org', 'wh4f.org', 'whyspam.me', 'willhackforfood.biz',
  'willselfdestruct.com', 'winemaven.info', 'wronghead.com', 'wuzup.net', 'wuzupmail.net',
  'www.e4ward.com', 'www.gishpuppy.com', 'www.mailinator.com', 'wwwnew.eu', 'x.ip6.li',
  'xagloo.com', 'xemaps.com', 'xents.com', 'xmaily.com', 'xoxy.net', 'yep.it', 'yogamaven.com',
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'yourdomain.com', 'ypmail.webarnak.fr.eu.org',
  'yuurok.com', 'z1p.biz', 'za.com', 'zehnminuten.de', 'zehnminutenmail.de', 'zippymail.info',
  'zoaxe.com', 'zoemail.net', 'zoemail.org', 'zomg.info',

  // Anonymous alias / relay / hide-my-email forwarding services (prevent unlimited 1-click aliases)
  'simplelogin.com', 'simplelogin.co', 'simplelogin.io', 'simplelogin.fr',
  'aleeas.com', 'slmail.me', 'slmails.com', 'silomails.com', '8alias.com', '8shield.net',
  'dralias.com', 'passmail.net', 'passmail.com', 'passinbox.com', 'passfwd.com',
  'anonaddy.com', 'anonaddy.me', 'addy.io',
  'mozmail.com', 'relay.firefox.com',
  'duck.com',
  '33mail.com', 'e4ward.com', 'mailshell.com', 'sneakemail.com', 'spamex.com', 'spamgourmet.com',
  'privaterelay.appleid.com', 'icloud-relay.com',
  'fastmail-alias.invalid', 'maskedemail.com', 'abine.com', 'blur.abine.com', 'opayq.com',
  'cloaked.id', 'cloaked.app', 'ironvest.com', 'reusable.email',
]);

// Known MX host suffixes used by rotating-domain temporary email generators.
// Checking MX targets catches brand-new throwaway domains on day 1!
export const DISPOSABLE_MX_HOSTS = [
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamailblock.com',
  'yopmail.com',
  'tempmail.com',
  'tempmail.plus',
  'temp-mail.org',
  'temp-mail.io',
  '1secmail.com',
  'mail.tm',
  'mail.gw',
  'mailsac.com',
  'trashmail.com',
  'trashmail.net',
  'moakt.com',
  'dropmail.me',
  'maildrop.cc',
  'inboxkitten.com',
  'emailfake.com',
  'generator.email',
  'tmailor.com',
  'harakirimail.com',
  'mailnesia.com',
  'dispostable.com',
  'spamgourmet.com',
  'burnermail.io',
  'simplelogin.co',
  'simplelogin.com',
  'anonaddy.me',
  'addy.io',
  '33mail.com',
  'mozmail.com',
  'duck.com',
  'mohmal.com',
  'getnada.com',
  'emailondeck.com',
  'tempmailo.com',
  'fakemail.net',
  'fakeinbox.com',
  '10minutemail.com',
  'tempr.email',
  'discard.email',
];

// Heuristic catch for newly spun-up clone burner domains (e.g. "tempmail99.xyz").
const BURNER_KEYWORD_RE =
  /(^|[.-])(tempmail|temp-mail|tempemail|tmpmail|throwaway|trashmail|trash-mail|10min(ute)?mail|guerrillamail|mailinator|burnermail|fakemail|fakeinbox|wegwerf|disposable|yopmail|1secmail|spambox|junkmail|maildrop|one-?time-?mail|getnada|anonaddy|simplelogin)([.-]|\d|$)/i;

export function parseExtraBlockedDomains(env = process.env) {
  const raw = String(env?.TRIAL_BLOCKED_DOMAINS || '').trim();
  if (!raw) return null;
  const set = new Set();
  for (const item of raw.split(',')) {
    const clean = item.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
    if (clean) set.add(clean);
  }
  return set.size ? set : null;
}

/**
 * Check whether a domain (or any parent domain / subdomain) is disposable,
 * an anonymous alias relay, or matches a known burner pattern.
 */
export function isDisposableDomain(domain, env = process.env) {
  const clean = String(domain || '').trim().toLowerCase().replace(/\.$/, '');
  if (!clean) return true;
  const extra = parseExtraBlockedDomains(env);

  // Walk exact domain and parent labels: e.g. "x.y.mailinator.com" -> "y.mailinator.com" -> "mailinator.com"
  const parts = clean.split('.');
  for (let i = 0; i <= parts.length - 2; i++) {
    const candidate = parts.slice(i).join('.');
    if (DISPOSABLE_DOMAINS.has(candidate)) return true;
    if (extra && extra.has(candidate)) return true;
  }

  if (BURNER_KEYWORD_RE.test(clean)) return true;
  return false;
}

export function isDisposableMxHost(exchange, env = process.env) {
  const host = String(exchange || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (isDisposableDomain(host, env)) return true;
  for (const bad of DISPOSABLE_MX_HOSTS) {
    if (host === bad || host.endsWith(`.${bad}`)) return true;
  }
  return false;
}
