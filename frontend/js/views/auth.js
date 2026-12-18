// Role-based Login & Registration View (Global Voice Bar excluded by architecture)
import { api, setToken } from "../api.js";
import { state } from "../state.js";
import { renderIcons } from "../utils.js";
import { showToast } from "../components/modal.js";

export function renderAuthView(onAuthenticated) {
  const authRoot = document.getElementById("auth-root");
  const shell = document.getElementById("app-shell");
  if (!authRoot || !shell) return;

  shell.classList.add("hidden");
  authRoot.classList.remove("hidden");

  let mode = "login";

  const draw = () => {
    authRoot.innerHTML = `
      <div class="auth-wrapper">
        <section class="auth-hero">
          <div class="brand-lockup">
            <span class="brand-badge">KK</span>
            <span>KakshaKeeper</span>
          </div>

          <div class="auth-hero-copy">
            <h1>Smart Campus Classrooms &amp; Maintenance, Unified.</h1>
            <p>
              KakshaKeeper connects students, faculty, and facility teams on one real-time platform —
              with conflict-free room bookings, photo-backed maintenance tracking, threaded student–staff chat,
              and voice-assisted campus AI.
            </p>
            <div class="auth-feature-pills">
              <span>Conflict-Free Bookings</span>
              <span>Photo Maintenance Ops</span>
              <span>Student–Staff Messaging</span>
              <span>Global Voice &amp; Gemini AI</span>
            </div>
          </div>

          <div style="font-size:0.8rem;opacity:0.78;">
            KakshaKeeper · Powered by FastAPI &amp; Supabase PostgreSQL
          </div>
        </section>

        <section class="auth-panel">
          <div class="auth-card">
            <div class="auth-tabs">
              <button type="button" class="auth-tab ${mode === "login" ? "active" : ""}" id="tab-login">Sign In</button>
              <button type="button" class="auth-tab ${mode === "register" ? "active" : ""}" id="tab-register">Create Account</button>
            </div>

            <div id="auth-error-box" class="hidden" style="background:#FEE2E2;color:#991B1B;padding:10px 12px;border-radius:10px;font-size:0.84rem;margin-bottom:14px;"></div>

            ${
              mode === "login"
                ? `
              <form id="login-form">
                <div class="form-group">
                  <label for="login-email">Campus Email</label>
                  <input class="form-control" type="email" id="login-email" placeholder="you@kakshakeeper.edu" required />
                </div>
                <div class="form-group">
                  <label for="login-password">Password</label>
                  <input class="form-control" type="password" id="login-password" placeholder="Enter password" required />
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;" id="login-submit-btn">
                  <i data-lucide="log-in"></i>
                  <span>Sign In to KakshaKeeper</span>
                </button>
              </form>

              <div class="demo-quick-logins">
                <p>Quick-Fill Seeded Demo Accounts (Password: Kaksha@2026)</p>
                <div class="demo-chips">
                  <button type="button" class="demo-chip" data-email="admin@kakshakeeper.edu">Admin</button>
                  <button type="button" class="demo-chip" data-email="faculty@kakshakeeper.edu">Faculty</button>
                  <button type="button" class="demo-chip" data-email="student@kakshakeeper.edu">Student</button>
                  <button type="button" class="demo-chip" data-email="staff@kakshakeeper.edu">Staff</button>
                  <button type="button" class="demo-chip" data-email="maintenance@kakshakeeper.edu">Maintenance</button>
                </div>
              </div>`
                : `
              <form id="register-form">
                <div class="form-group">
                  <label for="reg-name">Full Name</label>
                  <input class="form-control" type="text" id="reg-name" placeholder="e.g. Aarav Sharma" required />
                </div>
                <div class="form-group">
                  <label for="reg-email">Campus Email</label>
                  <input class="form-control" type="email" id="reg-email" placeholder="aarav@kakshakeeper.edu" required />
                </div>
                <div class="form-row">
                  <div class="form-group">
                    <label for="reg-role">Role</label>
                    <select class="form-control" id="reg-role">
                      <option value="Student">Student</option>
                      <option value="Faculty">Faculty</option>
                      <option value="Staff">Staff</option>
                      <option value="Maintenance">Maintenance</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="reg-dept">Department</label>
                    <input class="form-control" type="text" id="reg-dept" value="Computer Science & Engg" required />
                  </div>
                </div>
                <div class="form-group">
                  <label for="reg-password">Password (min 6 chars)</label>
                  <input class="form-control" type="password" id="reg-password" minlength="6" required />
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;" id="reg-submit-btn">
                  <i data-lucide="user-plus"></i>
                  <span>Register &amp; Enter KakshaKeeper</span>
                </button>
              </form>`
            }
          </div>
        </section>
      </div>
    `;

    renderIcons();

    document.getElementById("tab-login")?.addEventListener("click", () => {
      mode = "login";
      draw();
    });
    document.getElementById("tab-register")?.addEventListener("click", () => {
      mode = "register";
      draw();
    });

    authRoot.querySelectorAll(".demo-chip[data-email]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const emailInput = document.getElementById("login-email");
        const passInput = document.getElementById("login-password");
        if (emailInput) emailInput.value = btn.dataset.email;
        if (passInput) passInput.value = "Kaksha@2026";
      });
    });

    const showErr = (msg) => {
      const box = document.getElementById("auth-error-box");
      if (box) {
        box.textContent = msg;
        box.classList.remove("hidden");
      }
    };

    document.getElementById("login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("login-submit-btn");
      btn.disabled = true;
      try {
        const email = document.getElementById("login-email").value.trim();
        const password = document.getElementById("login-password").value;
        const res = await api.post("/auth/login", { email, password });
        setToken(res.access_token);
        state.user = res.user;
        showToast(`Welcome back to KakshaKeeper, ${res.user.name}!`, "success");
        onAuthenticated();
      } catch (err) {
        showErr(err.message);
        btn.disabled = false;
      }
    });

    document.getElementById("register-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("reg-submit-btn");
      btn.disabled = true;
      try {
        const payload = {
          name: document.getElementById("reg-name").value.trim(),
          email: document.getElementById("reg-email").value.trim(),
          role: document.getElementById("reg-role").value,
          department: document.getElementById("reg-dept").value.trim(),
          password: document.getElementById("reg-password").value,
        };
        const res = await api.post("/auth/register", payload);
        setToken(res.access_token);
        state.user = res.user;
        showToast(`Account created on KakshaKeeper!`, "success");
        onAuthenticated();
      } catch (err) {
        showErr(err.message);
        btn.disabled = false;
      }
    });
  };

  draw();
}
