let currentUser = JSON.parse(localStorage.getItem('agrivoice_user') || 'null');
let authToken = localStorage.getItem('agrivoice_token') || '';
let currentLang = localStorage.getItem('agrivoice_lang') || 'en';
let latestTelemetry = null;

const I18N = {
  en: {
    brandTitle: 'AgriVoice Connect (AgriVoice + 3D IoT)',
    brandSub: 'Voice & ESP32 Sensor-Connected 3D Smart Farming & Direct Marketplace',
    cartBtn: 'Cart',
    logoutBtn: 'Logout',
    voicePrompt: 'Press "Start Voice" to speak in Tamil, English, or Hindi (e.g., "Check farm status", "Show orders", "Logout")',
    startVoiceBtn: '🎙️ Start Voice',
    speakStatusBtn: '🔊 Speak Farm Status',
    loginHeading: '🔐 Account Login',
    selectRoleLabel: 'Select Login Role',
    roleFarmer: 'Farmer (Farmer ID / Email)',
    roleBuyer: 'Buyer (Email ID Mandatory)',
    roleDelivery: 'Delivery Person (Email ID Mandatory)',
    roleAdmin: 'Admin (Email ID / Phone)',
    idOrPhoneLabel: 'Farmer ID or Registered Email ID',
    passwordLabel: 'Password',
    forgotLink: '🔑 Forgot Password? (Verify via Email OTP)',
    loginBtn: 'Login',
    loginNote: '📧 Buyers & Delivery Partners log in using their mandatory Email ID so 6-digit OTP password reset works instantly and for free!',
    regHeading: '📝 New Registration (Buyers & Delivery Partners Only)',
    regWarn: '⚠️ Farmers and Admins cannot self-register here. Admin creates the Farmer ID. Buyers & Delivery Partners must register with a valid Email ID for login and OTP recovery.',
    regAsLabel: 'Register As',
    fullNameLabel: 'Full Name *',
    emailLabel: 'Email ID (Mandatory for Login & OTP) *',
    phoneLabel: 'Phone Number (For Delivery Contact) *',
    addressLabel: 'Delivery / Home Address *',
    createPassLabel: 'Create Password *',
    regBtn: 'Register Now',
    fpTitle: '🔑 Reset Password via Email OTP',
    sendOtpBtn: '📧 Send 6-Digit Email OTP',
    enterOtpLabel: 'Enter 6-Digit OTP from Email',
    newPassLabel: 'Create New Password',
    confirmPassLabel: 'Confirm New Password',
    verifyOtpBtn: '✅ Verify OTP & Update Password',
    systemOnline: '🟢 System Online',
    iotHeading: '📡 Live ESP32 Hardware & 3D Farm Link',
    iotSub: 'Real-time telemetry from Uzhavan ESP32 sensor node: Soil, Climate, Wildlife Perimeter, Soil pH/NPK & Pest Advisory',
    refreshSensorBtn: '🔄 Refresh Sensor',
    simulateBtn: '⚡ Simulate ESP32 Data',
    lblMoisture: '💧 SOIL MOISTURE',
    lblTemp: '🌡️ TEMPERATURE',
    lblHumidity: '☁️ AIR HUMIDITY',
    lblPump: '🚰 WATER PUMP STATUS',
    lblWildlife: '🐗 WILDLIFE INTRUSION',
    lblSoilHealth: '🌱 SOIL HEALTH (pH / NPK)',
    lblPestRisk: '🐛 PEST RISK ADVISORY',
    addCropHeading: '🌾 List Fresh Harvest on Direct Marketplace (with Crop Photo)',
    cropNameLbl: 'Crop Name',
    cropCategoryLbl: 'Category',
    cropPriceLbl: 'Price per kg (₹)',
    cropStockLbl: 'Available Stock (kg)',
    cropPhotoLbl: '📸 Upload Crop Photo',
    cropEmojiLbl: 'Fallback Emoji',
    publishCropBtn: '+ Publish Crop to Marketplace',
    adminHeading: '🛡️ Admin Control Panel — Provision Farmers & Manage Users',
    adminSub: 'Create Farmer IDs, Delivery Partners, or Admins and test Gmail OTP linking.',
    createUserBtn: '+ Create User Account',
    deliveryHeading: '🚚 Live Delivery Dispatch & Atomic Order Lock',
    deliverySub: 'Click Claim Order to exclusively lock a delivery. Once claimed, Farmer & Buyer contact numbers unlock automatically.',
    ordersHeading: '📦 Order Tracking & Delivery Status',
    marketHeading: '🛒 Direct From Farm — Marketplace (Cash on Delivery)',
    marketSub: 'Buy fresh produce directly from verified AgriVoice farmers with real-time delivery tracking.',
    basketTitle: '🛒 Your Farm Basket',
    placeOrderBtn: 'Place Order (COD)'
  },
  ta: {
    brandTitle: 'அக்ரிவாய்ஸ் கனெக்ட் (AgriVoice + 3D IoT)',
    brandSub: 'குரல் மற்றும் ESP32 சென்சார் இணைக்கப்பட்ட 3D ஸ்மார்ட் விவசாயம் & நேரடி சந்தை',
    cartBtn: 'கூடை',
    logoutBtn: 'வெளியேறு',
    voicePrompt: 'தமிழ், ஆங்கிலம் அல்லது இந்தியில் பேச "குரல் தொடங்கு" அழுத்தவும் (உம்: "நிலை", "ஆர்டர்", "வெளியேறு")',
    startVoiceBtn: '🎙️ குரல் தொடங்கு',
    speakStatusBtn: '🔊 பண்ணை நிலை கேள்',
    loginHeading: '🔐 கணக்கு உள்நுழைவு (Login)',
    selectRoleLabel: 'பங்கு தேர்வு செய்க (Select Role)',
    roleFarmer: 'விவசாயி (Farmer ID / Email)',
    roleBuyer: 'வாங்குபவர் (Email ID கட்டாயம்)',
    roleDelivery: 'விநியோகஸ்தர் (Email ID கட்டாயம்)',
    roleAdmin: 'அட்மின் (Email ID / Phone)',
    idOrPhoneLabel: 'விவசாயி ஐடி அல்லது பதிவு செய்த Email ID',
    passwordLabel: 'கடவுச்சொல் (Password)',
    forgotLink: '🔑 கடவுச்சொல் மறந்துவிட்டதா? (Email OTP மூலம் மாற்றவும்)',
    loginBtn: 'உள்நுழைக (Login)',
    loginNote: '📧 வாங்குபவர் மற்றும் விநியோகஸ்தர் தங்கள் Email ID மூலம் உள்நுழைய வேண்டும்; இதனால் இலவச Email OTP மூலம் கடவுச்சொல்லை எளிதாக மாற்றலாம்.',
    regHeading: '📝 புதிய பதிவு (வாங்குபவர்கள் & விநியோகஸ்தர்கள் மட்டும்)',
    regWarn: '⚠️ விவசாயிகள் மற்றும் அட்மின் இங்கே பதிவு செய்ய முடியாது. வாங்குபவர் & விநியோகஸ்தர் பதிவு செய்ய Email ID கட்டாயம்.',
    regAsLabel: 'பதிவு வகை',
    fullNameLabel: 'முழுப் பெயர் *',
    emailLabel: 'மின்னஞ்சல் (Email ID கட்டாயம்) *',
    phoneLabel: 'மொபைல் எண் (டெலிவரி தொடர்புக்கு) *',
    addressLabel: 'முகவரி (Address) *',
    createPassLabel: 'புதிய கடவுச்சொல் *',
    regBtn: 'இப்போது பதிவு செய்க',
    fpTitle: '🔑 Email OTP மூலம் கடவுச்சொல் மாற்றுதல்',
    sendOtpBtn: '📧 6-இலக்க Email OTP அனுப்பு',
    enterOtpLabel: 'மின்னஞ்சலில் வந்த 6-இலக்க OTP உள்ளிடவும்',
    newPassLabel: 'புதிய கடவுச்சொல்',
    confirmPassLabel: 'கடவுச்சொல்லை உறுதி செய்க',
    verifyOtpBtn: '✅ OTP சரிபார்த்து கடவுச்சொல் மாற்று',
    systemOnline: '🟢 சென்சார் இணைப்பில் உள்ளது',
    iotHeading: '📡 நேரடி ESP32 சென்சார் & 3D பண்ணை கண்காணிப்பு',
    iotSub: 'மண் ஈரப்பதம், வெப்பநிலை, காட்டு விலங்கு எச்சரிக்கை, மண் வளம் (pH/NPK) மற்றும் பூச்சி தாக்குதல் தகவல்',
    refreshSensorBtn: '🔄 புதுப்பி',
    simulateBtn: '⚡ ESP32 சோதனை தரவு',
    lblMoisture: '💧 மண் ஈரப்பதம்',
    lblTemp: '🌡️ வெப்பநிலை',
    lblHumidity: '☁️ காற்றின் ஈரப்பதம்',
    lblPump: '🚰 தண்ணீர் பம்ப் நிலை',
    lblWildlife: '🐗 விலங்குகள் ஊடுருவல் எச்சரிக்கை',
    lblSoilHealth: '🌱 மண் வளம் (pH / NPK)',
    lblPestRisk: '🐛 பூச்சி தாக்குதல் அபாயம்',
    addCropHeading: '🌾 நேரடி சந்தையில் விளைபொருளை பதிவேற்றுக (புகைப்படத்துடன்)',
    cropNameLbl: 'பயிர் பெயர்',
    cropCategoryLbl: 'வகை',
    cropPriceLbl: 'கிலோ விலை (₹)',
    cropStockLbl: 'கையிருப்பு (கிலோ)',
    cropPhotoLbl: '📸 பயிர் புகைப்படம் பதிவேற்றுக',
    cropEmojiLbl: 'சின்னம் (Emoji)',
    publishCropBtn: '+ சந்தையில் பதிவிடுக',
    adminHeading: '🛡️ அட்மின் கட்டுப்பாட்டு அறை — விவசாயிகள் & பயனர் மேலாண்மை',
    adminSub: 'புதிய விவசாயி ஐடி, விநியோகஸ்தர் கணக்குகளை உருவாக்கவும் மற்றும் Gmail OTP இணைப்பைச் சோதிக்கவும்.',
    createUserBtn: '+ புதிய கணக்கு உருவாக்கு',
    deliveryHeading: '🚚 நேரடி டெலிவரி & ஆர்டர் லாக் (Atomic Lock)',
    deliverySub: 'ஆர்டரை ஏற்க "Claim Order" அழுத்தவும். ஏற்றவுடன் விவசாயி மற்றும் வாங்குபவர் எண்கள் தெரியும்.',
    ordersHeading: '📦 ஆர்டர் நிலை & டெலிவரி விவரம்',
    marketHeading: '🛒 விவசாயிகளிடமிருந்து நேரடி விற்பனை சந்தை (COD)',
    marketSub: 'விவசாயிகளிடமிருந்து நேரடியாக புதிய காய்கறிகள் மற்றும் தானியங்களை வாங்குங்கள்.',
    basketTitle: '🛒 உங்கள் கூடை',
    placeOrderBtn: 'ஆர்டர் செய்க (COD)'
  },
  hi: {
    brandTitle: 'एग्रीवॉयस कनेक्ट (AgriVoice + 3D IoT)',
    brandSub: 'वॉयस और ESP32 सेंसर-आधारित 3D स्मार्ट खेती और सीधा बाज़ार',
    cartBtn: 'कार्ट',
    logoutBtn: 'लॉगआउट',
    voicePrompt: 'तमिल, अंग्रेज़ी या हिंदी में बोलने के लिए "Start Voice" दबाएँ',
    startVoiceBtn: '🎙️ वॉयस शुरू करें',
    speakStatusBtn: '🔊 खेत की स्थिति सुनें',
    loginHeading: '🔐 अकाउंट लॉगिन',
    selectRoleLabel: 'भूमिका चुनें (Role)',
    roleFarmer: 'किसान (Farmer ID / Email)',
    roleBuyer: 'खरीदार (Email ID अनिवार्य)',
    roleDelivery: 'डिलीवरी पार्टनर (Email ID अनिवार्य)',
    roleAdmin: 'एडमिन (Email ID / Phone)',
    idOrPhoneLabel: 'किसान आईडी या पंजीकृत Email ID',
    passwordLabel: 'पासवर्ड',
    forgotLink: '🔑 पासवर्ड भूल गए? (Email OTP से रीसेट करें)',
    loginBtn: 'लॉगिन करें',
    loginNote: '📧 खरीदार और डिलीवरी पार्टनर अपने अनिवार्य Email ID से लॉगिन करें ताकि निःशुल्क Email OTP तुरंत काम करे।',
    regHeading: '📝 नया पंजीकरण (केवल खरीदार और डिलीवरी पार्टनर)',
    regWarn: '⚠️ किसान और एडमिन यहाँ पंजीकरण नहीं कर सकते। खरीदार और डिलीवरी के लिए Email ID अनिवार्य है।',
    regAsLabel: 'पंजीकरण प्रकार',
    fullNameLabel: 'पूरा नाम *',
    emailLabel: 'ईमेल आईडी (लॉगिन और OTP के लिए अनिवार्य) *',
    phoneLabel: 'मोबाइल नंबर *',
    addressLabel: 'पूरा पता *',
    createPassLabel: 'पासवर्ड बनाएँ *',
    regBtn: 'अभी पंजीकरण करें',
    fpTitle: '🔑 Email OTP द्वारा पासवर्ड रीसेट',
    sendOtpBtn: '📧 6-अंकीय Email OTP भेजें',
    enterOtpLabel: 'ईमेल में आया 6-अंकीय OTP दर्ज करें',
    newPassLabel: 'नया पासवर्ड',
    confirmPassLabel: 'नए पासवर्ड की पुष्टि करें',
    verifyOtpBtn: '✅ OTP सत्यापित करें और पासवर्ड बदलें',
    systemOnline: '🟢 सिस्टम ऑनलाइन',
    iotHeading: '📡 लाइव ESP32 हार्डवेयर और 3D फ़ार्म लिंक',
    iotSub: 'मिट्टी की नमी, तापमान, जंगली जानवर अलर्ट, मिट्टी स्वास्थ्य (pH/NPK) और कीट सलाह',
    refreshSensorBtn: '🔄 रिफ्रेश सेंसर',
    simulateBtn: '⚡ ESP32 डेटा सिमुलेट करें',
    lblMoisture: '💧 मिट्टी की नमी',
    lblTemp: '🌡️ तापमान',
    lblHumidity: '☁️ हवा की नमी',
    lblPump: '🚰 पानी पंप स्थिति',
    lblWildlife: '🐗 जंगली जानवर अलर्ट',
    lblSoilHealth: '🌱 मिट्टी स्वास्थ्य (pH / NPK)',
    lblPestRisk: '🐛 कीट जोखिम सलाह',
    addCropHeading: '🌾 सीधे बाज़ार में फसल जोड़ें (फोटो सहित)',
    cropNameLbl: 'फसल का नाम',
    cropCategoryLbl: 'श्रेणी',
    cropPriceLbl: 'कीमत प्रति किलो (₹)',
    cropStockLbl: 'उपलब्ध स्टॉक (किलो)',
    cropPhotoLbl: '📸 फसल की फोटो अपलोड करें',
    cropEmojiLbl: 'इमोजी',
    publishCropBtn: '+ बाज़ार में प्रकाशित करें',
    adminHeading: '🛡️ एडमिन कंट्रोल पैनल — किसान और उपयोगकर्ता प्रबंधन',
    adminSub: 'नए किसान आईडी और उपयोगकर्ता बनाएँ।',
    createUserBtn: '+ नया अकाउंट बनाएँ',
    deliveryHeading: '🚚 लाइव डिलीवरी डिस्पैच और ऑर्डर लॉक',
    deliverySub: 'ऑर्डर लॉक करने के लिए Claim Order दबाएँ।',
    ordersHeading: '📦 ऑर्डर ट्रैकिंग और डिलीवरी स्थिति',
    marketHeading: '🛒 सीधे खेत से — बाज़ार (Cash on Delivery)',
    marketSub: 'सत्यापित किसानों से सीधे ताज़ी उपज खरीदें।',
    basketTitle: '🛒 आपकी टोकरी',
    placeOrderBtn: 'ऑर्डर करें (COD)'
  }
};

function updateLoginRoleUI() {
  const role = document.getElementById('loginRole').value;
  const label = document.getElementById('loginIdLabel');
  const input = document.getElementById('loginIdentifier');

  if (role === 'buyer' || role === 'delivery') {
    label.textContent = currentLang === 'ta'
      ? 'பதிவு செய்த Email ID (கட்டாயம்)'
      : currentLang === 'hi'
      ? 'पंजीकृत Email ID (अनिवार्य)'
      : 'Registered Email ID (Mandatory)';
    input.type = 'email';
    input.placeholder = 'yourname@gmail.com';
  } else if (role === 'farmer') {
    label.textContent = currentLang === 'ta'
      ? 'விவசாயி ஐடி (Farmer ID) அல்லது Email ID'
      : 'Farmer ID or Registered Email ID';
    input.type = 'text';
    input.placeholder = 'e.g., SEC25SC059 or farmer@gmail.com';
  } else {
    label.textContent = 'Admin Email ID or Phone Number';
    input.type = 'text';
    input.placeholder = 'admin@gmail.com or 8072872240';
  }
}

function updateFpRoleUI() {
  const role = document.getElementById('fpRole').value;
  const label = document.getElementById('fpIdLabel');
  const input = document.getElementById('fpIdentifier');

  if (role === 'buyer' || role === 'delivery') {
    label.textContent = 'Registered Email ID (Mandatory)';
    input.type = 'email';
    input.placeholder = 'yourname@gmail.com';
  } else {
    label.textContent = 'Registered Email ID or Farmer ID';
    input.type = 'text';
    input.placeholder = 'yourname@gmail.com or SEC25SC059';
  }
}

function setLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('agrivoice_lang', lang);

  document.querySelectorAll('.lang-switch button').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`lang-${lang}`);
  if (btn) btn.classList.add('active');

  const dict = I18N[lang] || I18N.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) {
      el.textContent = dict[key];
    }
  });
  updateLoginRoleUI();
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`
  };
}

async function handleLogin() {
  const role = document.getElementById('loginRole').value;
  const identifier = document.getElementById('loginIdentifier').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!identifier || !password) {
    alert('Please enter your Email ID / Farmer ID and Password');
    return;
  }

  if ((role === 'buyer' || role === 'delivery') && !identifier.includes('@')) {
    alert('Please enter your registered Email ID (e.g., name@gmail.com) to log in.');
    return;
  }

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, identifier, password })
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Login failed');
      return;
    }

    currentUser = data.user;
    authToken = data.token;
    localStorage.setItem('agrivoice_user', JSON.stringify(currentUser));
    localStorage.setItem('agrivoice_token', authToken);
    renderDashboard();
  } catch (err) {
    alert(err.message || 'Network error');
  }
}

async function handleRegister() {
  const role = document.getElementById('regRole').value;
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const phone = document.getElementById('regPhone').value.trim();
  const address = document.getElementById('regAddress').value.trim();
  const password = document.getElementById('regPassword').value;

  if (!name || !email || !phone || !address || !password) {
    alert('All fields including Email ID are mandatory!');
    return;
  }
  if (!email.includes('@')) {
    alert('Please enter a valid Email ID (e.g., yourname@gmail.com)');
    return;
  }

  try {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, name, email, phone, address, password })
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Registration failed');
      return;
    }

    currentUser = data.user;
    authToken = data.token;
    localStorage.setItem('agrivoice_user', JSON.stringify(currentUser));
    localStorage.setItem('agrivoice_token', authToken);
    renderDashboard();
  } catch (err) {
    alert(err.message || 'Registration error');
  }
}

// Forgot Password Email OTP Modal Flow
function openForgotPasswordModal() {
  const selectedLoginRole = document.getElementById('loginRole').value;
  const typedLoginId = document.getElementById('loginIdentifier').value.trim();

  document.getElementById('fpRole').value = selectedLoginRole;
  updateFpRoleUI();
  document.getElementById('fpIdentifier').value = typedLoginId;
  document.getElementById('fpOtpInput').value = '';
  document.getElementById('fpNewPassword').value = '';
  document.getElementById('fpConfirmPassword').value = '';
  document.getElementById('fpOtpMessage').classList.add('hidden');
  document.getElementById('fpStep2').classList.add('hidden');
  document.getElementById('forgotModal').classList.remove('hidden');
}

function closeForgotPasswordModal() {
  document.getElementById('forgotModal').classList.add('hidden');
}

async function sendForgotOtp() {
  const role = document.getElementById('fpRole').value;
  const identifier = document.getElementById('fpIdentifier').value.trim();

  if (!identifier) {
    alert('Please enter your registered Email ID');
    return;
  }

  const btn = document.getElementById('sendOtpBtn');
  btn.disabled = true;
  btn.textContent = 'Sending Email OTP...';

  try {
    const res = await fetch('/api/forgot-password/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, identifier })
    });
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || 'Could not send Email OTP');
      return;
    }

    const msgBox = document.getElementById('fpOtpMessage');
    msgBox.classList.remove('hidden');
    msgBox.textContent = `✅ ${data.message}. Check your Gmail inbox or Spam folder (valid for 10 minutes).`;

    document.getElementById('fpStep2').classList.remove('hidden');
  } catch (err) {
    alert(err.message || 'Failed to send Email OTP');
  } finally {
    btn.disabled = false;
    btn.textContent = '📧 Resend Email OTP';
  }
}

async function submitPasswordReset() {
  const role = document.getElementById('fpRole').value;
  const identifier = document.getElementById('fpIdentifier').value.trim();
  const otp = document.getElementById('fpOtpInput').value.trim();
  const newPassword = document.getElementById('fpNewPassword').value;
  const confirmPassword = document.getElementById('fpConfirmPassword').value;

  if (!otp || !newPassword) return alert('Enter the 6-digit OTP and new password');
  if (newPassword !== confirmPassword) return alert('Passwords do not match!');

  try {
    const res = await fetch('/api/forgot-password/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, identifier, otp, newPassword })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error || 'Password reset failed');

    alert('✅ Password updated! Please log in with your new password.');
    document.getElementById('loginRole').value = role;
    updateLoginRoleUI();
    document.getElementById('loginIdentifier').value = identifier;
    document.getElementById('loginPassword').value = '';
    closeForgotPasswordModal();
  } catch (err) {
    alert(err.message || 'Reset error');
  }
}

function logout() {
  currentUser = null;
  authToken = '';
  localStorage.removeItem('agrivoice_user');
  localStorage.removeItem('agrivoice_token');
  document.getElementById('authSection').classList.remove('hidden');
  document.getElementById('dashboardSection').classList.add('hidden');
  document.getElementById('logoutBtn').classList.add('hidden');
}

function renderDashboard() {
  if (!currentUser) return;

  document.getElementById('authSection').classList.add('hidden');
  document.getElementById('dashboardSection').classList.remove('hidden');
  document.getElementById('logoutBtn').classList.remove('hidden');

  document.getElementById('welcomeUser').textContent = `Welcome, ${currentUser.name}`;
  document.getElementById('userMeta').textContent =
    `Role: ${currentUser.role.toUpperCase()}` +
    (currentUser.email ? ` | Email: ${currentUser.email}` : '') +
    ` | Phone: ${currentUser.phone}` +
    (currentUser.farmer_id ? ` | Farmer ID: ${currentUser.farmer_id}` : '');

  document.getElementById('farmerPanel').classList.add('hidden');
  document.getElementById('adminPanel').classList.add('hidden');
  document.getElementById('deliveryPanel').classList.add('hidden');

  if (currentUser.role === 'farmer') {
    document.getElementById('farmerPanel').classList.remove('hidden');
    document.getElementById('linkedFarmerSub').textContent = `Linked Farmer: ${currentUser.farmer_id}`;
    fetchIoTData();
  } else if (currentUser.role === 'admin') {
    document.getElementById('adminPanel').classList.remove('hidden');
    document.getElementById('farmerPanel').classList.remove('hidden');
    fetchIoTData();
    loadAdminUsers();
  } else if (currentUser.role === 'delivery') {
    document.getElementById('deliveryPanel').classList.remove('hidden');
  }

  if (typeof loadOrders === 'function') loadOrders();
  if (typeof loadProducts === 'function') loadProducts();
}

function updateIoTUI(data) {
  latestTelemetry = data;
  document.getElementById('soilMoistureVal').textContent = `${data.soil_moisture} %`;
  document.getElementById('tempVal').textContent = `${data.temperature} °C`;
  document.getElementById('humidityVal').textContent = `${data.humidity} %`;
  document.getElementById('pumpVal').textContent = data.pump_status;
  document.getElementById('pumpSub').textContent =
    data.pump_status === 'ON' ? 'Low moisture — Irrigation active.' : 'Soil moisture is healthy.';

  const wildlifeVal = document.getElementById('wildlifeVal');
  const wildlifeSub = document.getElementById('wildlifeSub');
  const wildlifeCard = document.getElementById('wildlifeCard');
  const badge = document.getElementById('liveAlertBadge');

  if (data.wildlife_detected) {
    wildlifeVal.textContent = 'ALERT!';
    wildlifeVal.style.color = '#f87171';
    wildlifeSub.textContent = `${data.wildlife_type} Detected! Buzzer ON`;
    wildlifeCard.style.borderColor = '#ef4444';
    badge.className = 'badge-alert';
    badge.textContent = `🚨 WILDLIFE ALERT: ${data.wildlife_type}`;
    speakText(`Warning! ${data.wildlife_type} detected near your farm perimeter. Ultrasonic repeller activated.`);
  } else {
    wildlifeVal.textContent = 'CLEAR';
    wildlifeVal.style.color = '#34d399';
    wildlifeSub.textContent = 'PIR Perimeter Safe';
    wildlifeCard.style.borderColor = '#1b5446';
    badge.className = 'badge-safe';
    badge.textContent = '🟢 Farm Perimeter Clear';
  }

  document.getElementById('soilPhVal').textContent = `${data.soil_ph ?? 6.5} pH`;
  document.getElementById('soilNpkSub').textContent = data.soil_npk || 'Optimal (N:P:K Balanced)';

  const pestVal = document.getElementById('pestVal');
  const pestSub = document.getElementById('pestSub');
  const pestCard = document.getElementById('pestCard');
  const riskLabel = (data.pest_risk || 'Low').split(' ')[0].toUpperCase();
  pestVal.textContent = riskLabel;
  pestSub.textContent = data.pest_risk || 'Microclimate Normal';

  if (riskLabel === 'HIGH') {
    pestVal.style.color = '#fbbf24';
    pestCard.style.borderColor = '#f59e0b';
  } else {
    pestVal.style.color = '#ffffff';
    pestCard.style.borderColor = '#1b5446';
  }
}

async function fetchIoTData() {
  const fId = currentUser?.farmer_id || 'SEC25SC059';
  try {
    const res = await fetch(`/api/iot-data/${fId}`);
    const data = await res.json();
    updateIoTUI(data);
  } catch (err) {
    console.error('IoT fetch error:', err);
  }
}

async function simulateIoTData() {
  const fId = currentUser?.farmer_id || 'SEC25SC059';
  try {
    const res = await fetch('/api/iot-simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ farmer_id: fId })
    });
    const data = await res.json();
    updateIoTUI(data);
  } catch (err) {
    alert('Simulation failed: ' + err.message);
  }
}

async function testEmailSetup() {
  const toEmail = prompt('Enter an email address to send a test OTP connection email:', currentUser?.email || '');
  if (!toEmail) return;
  try {
    const res = await fetch('/api/test-email-setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toEmail })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error || 'Email test failed');
    alert(`✅ ${data.message}`);
  } catch (err) {
    alert(err.message);
  }
}

async function adminCreateUser() {
  const payload = {
    role: document.getElementById('adminNewRole').value,
    name: document.getElementById('adminNewName').value.trim(),
    email: document.getElementById('adminNewEmail').value.trim(),
    phone: document.getElementById('adminNewPhone').value.trim(),
    farmer_id: document.getElementById('adminNewFarmerId').value.trim(),
    address: document.getElementById('adminNewAddress').value.trim(),
    password: document.getElementById('adminNewPassword').value
  };
  const res = await fetch('/api/admin/users', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Failed to create user');
  alert('✅ User account created!');
  document.getElementById('adminNewName').value = '';
  document.getElementById('adminNewEmail').value = '';
  document.getElementById('adminNewPhone').value = '';
  document.getElementById('adminNewFarmerId').value = '';
  document.getElementById('adminNewAddress').value = '';
  document.getElementById('adminNewPassword').value = '';
  loadAdminUsers();
}

async function adminDeleteUser(userId) {
  if (!confirm('Remove this user account?')) return;
  const res = await fetch(`/api/admin/users/${userId}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  if (res.ok) loadAdminUsers();
}

async function loadAdminUsers() {
  const res = await fetch('/api/admin/users', { headers: authHeaders() });
  if (!res.ok) return;
  const users = await res.json();

  const farmers = users.filter(u => u.role === 'farmer').length;
  const buyers = users.filter(u => u.role === 'buyer').length;
  const delivery = users.filter(u => u.role === 'delivery').length;

  document.getElementById('adminStatsBar').innerHTML = `
    <div class="stat-pill"><strong>${users.length}</strong>Total Users</div>
    <div class="stat-pill"><strong>${farmers}</strong>Farmers</div>
    <div class="stat-pill"><strong>${buyers}</strong>Buyers</div>
    <div class="stat-pill"><strong>${delivery}</strong>Delivery Partners</div>
  `;

  document.getElementById('adminUsersList').innerHTML = users
    .map(u => `
      <div class="order-card">
        <div>
          <span class="status-badge status-claimed">${u.role}</span>
          <h3>${u.name}</h3>
          ${u.email ? `<p>📧 <strong>${u.email}</strong></p>` : '<p style="color:#fbbf24;">⚠️ No Email linked</p>'}
          <p>📞 ${u.phone}</p>
          ${u.farmer_id ? `<p>🌾 Farmer ID: <strong>${u.farmer_id}</strong></p>` : ''}
          ${u.address ? `<p>📍 ${u.address}</p>` : ''}
        </div>
        ${u.role !== 'admin' ? `<button class="btn-danger" style="margin-top:10px;" onclick="adminDeleteUser('${u.id}')">Remove User</button>` : ''}
      </div>
    `)
    .join('');
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = currentLang === 'ta' ? 'ta-IN' : currentLang === 'hi' ? 'hi-IN' : 'en-IN';
  window.speechSynthesis.speak(utter);
}

function speakFarmSummary() {
  if (!latestTelemetry) {
    speakText('Farm sensors are online. Please log in as a farmer to hear live telemetry.');
    return;
  }
  const t = latestTelemetry;
  const msg = `Soil moisture is ${t.soil_moisture} percent. Temperature is ${t.temperature} degrees. Soil pH is ${t.soil_ph}. Pest risk is ${t.pest_risk}. Wildlife perimeter is ${t.wildlife_detected ? 'Alert, ' + t.wildlife_type + ' detected' : 'clear'}.`;
  speakText(msg);
}

function startVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('Voice recognition is supported in Chrome / Edge browsers.');
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = currentLang === 'ta' ? 'ta-IN' : currentLang === 'hi' ? 'hi-IN' : 'en-US';
  recognition.onresult = (event) => {
    const command = event.results[0][0].transcript;
    document.getElementById('voiceTranscript').textContent = `Heard: "${command}"`;
    const lower = command.toLowerCase();
    if (lower.includes('logout') || lower.includes('வெளியேறு')) logout();
    else if (lower.includes('status') || lower.includes('farm') || lower.includes('நிலை')) speakFarmSummary();
    else if (lower.includes('order') || lower.includes('ஆர்டர்')) loadOrders();
  };
  recognition.start();
}

window.addEventListener('DOMContentLoaded', () => {
  setLanguage(currentLang);
  updateLoginRoleUI();
  if (currentUser && authToken) renderDashboard();
});
