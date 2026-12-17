// JuezLeyUY-Setup-<version>.exe — instalador de Juez Ley UY (DERECHO/JURISPRUDENCIA-UY).
//
// Lo arma scripts/instalador.mjs: el ZIP con la app (código + 6.510 leyes + índices +
// node_modules + node.exe + el lanzador) va ADJUNTO a este .exe, después del stub, con
// un pie de 24 bytes:
//     [0..8)   "JLUYPAK1"   magia
//     [8..16)  int64 LE     offset donde empieza el ZIP
//     [16..24) int64 LE     largo del ZIP
// El stub se lee a sí mismo, copia ese tramo a un temporal y extrae con ZipArchive
// (System.IO.Compression, incluido en .NET Framework 4.5+ de Windows).
//
// Uso:
//   JuezLeyUY-Setup-1.2.1.exe                 ventana (carpeta destino, accesos, progreso)
//   JuezLeyUY-Setup-1.2.1.exe /S              silencioso, carpeta por defecto
//   ... /D="C:\ruta"                          cambia la carpeta destino
//   ... /NOLNK  /NOABRIR                      no crear accesos / no abrir al terminar
//
// C# 5 (.NET Framework 4.x): sin interpolación de cadenas ni características nuevas.

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

namespace JuezLeyUY
{
    static class Programa
    {
        public const string MAGIA = "JLUYPAK1";
        public const string NOMBRE = "Juez Ley UY";
        public const string VERSION = "@VERSION@";

        [STAThread]
        static int Main(string[] args)
        {
            bool silencioso = false;
            bool sinAccesos = false;
            bool noAbrir = false;
            string destino = null;

            foreach (string bruto in args)
            {
                string a = bruto.Trim();
                if (a == "/S" || a == "/s" || a == "/silent" || a == "/silencioso") silencioso = true;
                else if (a == "/NOLNK" || a == "/nolink") sinAccesos = true;
                else if (a == "/NOABRIR" || a == "/noabrir") noAbrir = true;
                else if (a.StartsWith("/D=")) destino = a.Substring(3).Trim('"');
            }

            if (string.IsNullOrEmpty(destino))
            {
                destino = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "JuezLeyUY");
            }

            if (silencioso)
            {
                try
                {
                    Instalador.Instalar(destino, null);
                    if (!sinAccesos) Instalador.CrearAccesos(destino);
                    if (!noAbrir) Instalador.IniciarApp(destino);
                    return 0;
                }
                catch (Exception e)
                {
                    try
                    {
                        File.WriteAllText(
                            Path.Combine(Path.GetTempPath(), "jluy-instalacion-error.txt"),
                            DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + e.ToString());
                    }
                    catch { }
                    return 1;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Ventana(destino));
            return 0;
        }
    }

    static class Instalador
    {
        public static string ExePropio()
        {
            try { return Assembly.GetExecutingAssembly().Location; }
            catch { return Application.ExecutablePath; }
        }

        /// <summary>Extrae el paquete adjunto al .exe en la carpeta destino.</summary>
        public static void Instalar(string destino, Action<int, string> progreso)
        {
            Directory.CreateDirectory(destino);
            string temporal = Path.Combine(Path.GetTempPath(), "jluy-" + Guid.NewGuid().ToString("N") + ".zip");
            CopiarPaquete(temporal);
            try
            {
                using (ZipArchive zip = ZipFile.OpenRead(temporal))
                {
                    int total = zip.Entries.Count;
                    if (total == 0) throw new Exception("El paquete viene vacío.");
                    int hechos = 0;
                    foreach (ZipArchiveEntry e in zip.Entries)
                    {
                        string rel = e.FullName.Replace('/', Path.DirectorySeparatorChar);
                        string ruta = Path.Combine(destino, rel);
                        bool esCarpeta = e.FullName.EndsWith("/") || e.FullName.EndsWith("\\");
                        if (esCarpeta)
                        {
                            Directory.CreateDirectory(ruta);
                        }
                        else
                        {
                            string dir = Path.GetDirectoryName(ruta);
                            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                            e.ExtractToFile(ruta, true);
                        }
                        hechos++;
                        if (progreso != null && (hechos % 25 == 0 || hechos == total))
                        {
                            progreso((int)((long)hechos * 100 / total), e.Name);
                        }
                    }
                }
            }
            finally
            {
                try { if (File.Exists(temporal)) File.Delete(temporal); } catch { }
            }

            try
            {
                File.WriteAllText(
                    Path.Combine(destino, "VERSION-INSTALADA.txt"),
                    Programa.NOMBRE + " " + Programa.VERSION + "\r\n" +
                    "Instalado el " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "\r\n" +
                    "Abrilo con JuezLeyUY.exe (o con el acceso directo del Escritorio).\r\n");
            }
            catch { }

            // Desinstalador: borra esta carpeta y los accesos directos. No toca nada
            // más del equipo (no hay claves de registro ni servicios).
            try
            {
                File.WriteAllText(
                    Path.Combine(destino, "Desinstalar.cmd"),
                    "@echo off\r\n" +
                    "setlocal\r\n" +
                    "set DIR=%~dp0\r\n" +
                    "taskkill /f /im JuezLeyUY.exe >nul 2>nul\r\n" +
                    "del /q \"%USERPROFILE%\\Desktop\\Juez Ley UY.lnk\" >nul 2>nul\r\n" +
                    "del /q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Juez Ley UY.lnk\" >nul 2>nul\r\n" +
                    "echo Cerrando el servidor si sigue abierto...\r\n" +
                    "taskkill /f /im node.exe >nul 2>nul\r\n" +
                    "echo Borrando %DIR% ...\r\n" +
                    "rmdir /s /q \"%DIR%\"\r\n" +
                    "echo Listo.\r\n");
            }
            catch { }
        }

        /// <summary>Copia el tramo [offset, offset+largo) del propio .exe al ZIP temporal.</summary>
        static void CopiarPaquete(string destinoZip)
        {
            string exe = ExePropio();
            using (FileStream fs = new FileStream(exe, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (fs.Length < 64) throw new Exception("El instalador no contiene el paquete de la aplicación.");
                fs.Seek(-24, SeekOrigin.End);
                byte[] pie = new byte[24];
                int leidos = 0;
                while (leidos < 24)
                {
                    int n = fs.Read(pie, leidos, 24 - leidos);
                    if (n <= 0) break;
                    leidos += n;
                }
                string magia = System.Text.Encoding.ASCII.GetString(pie, 0, 8);
                if (magia != Programa.MAGIA)
                {
                    throw new Exception("El instalador no contiene el paquete de la aplicación (pie inválido).");
                }
                long inicio = BitConverter.ToInt64(pie, 8);
                long largo = BitConverter.ToInt64(pie, 16);
                if (inicio <= 0 || largo <= 0 || inicio + largo > fs.Length)
                {
                    throw new Exception("El paquete del instalador está dañado.");
                }
                fs.Seek(inicio, SeekOrigin.Begin);
                using (FileStream o = new FileStream(destinoZip, FileMode.Create, FileAccess.Write))
                {
                    byte[] buf = new byte[1048576];
                    long resto = largo;
                    while (resto > 0)
                    {
                        int n = fs.Read(buf, 0, (int)Math.Min((long)buf.Length, resto));
                        if (n <= 0) break;
                        o.Write(buf, 0, n);
                        resto -= n;
                    }
                }
            }
        }

        /// <summary>Accesos directos en el Escritorio y en el Menú Inicio (por usuario).</summary>
        public static void CrearAccesos(string destino)
        {
            string exe = Path.Combine(destino, "JuezLeyUY.exe");
            if (!File.Exists(exe)) return;
            try
            {
                string escritorio = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                if (escritorio.Length > 0)
                {
                    CrearAcceso(Path.Combine(escritorio, "Juez Ley UY.lnk"), exe, destino);
                }
                string inicio = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                if (inicio.Length > 0)
                {
                    CrearAcceso(Path.Combine(inicio, "Juez Ley UY.lnk"), exe, destino);
                }
            }
            catch { }
        }

        static void CrearAcceso(string rutaLnk, string exe, string carpeta)
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            if (t == null) return;
            object sh = Activator.CreateInstance(t);
            object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { rutaLnk });
            Type st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { exe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { carpeta });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { exe + ",0" });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc,
                new object[] { Programa.NOMBRE + " - chat legal con la normativa uruguaya" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }

        public static void IniciarApp(string destino)
        {
            string exe = Path.Combine(destino, "JuezLeyUY.exe");
            if (!File.Exists(exe)) return;
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exe);
                psi.WorkingDirectory = destino;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            catch { }
        }
    }

    class Ventana : Form
    {
        TextBox txtDestino;
        Button btnCambiar;
        Button btnInstalar;
        Button btnSalir;
        CheckBox chkAccesos;
        CheckBox chkAbrir;
        ProgressBar barra;
        Label lblEstado;
        bool instalando = false;
        bool listo = false;

        public Ventana(string destinoInicial)
        {
            Text = "Instalar " + Programa.NOMBRE + " " + Programa.VERSION;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(560, 336);
            Font = new Font("Segoe UI", 9F);
            BackColor = Color.White;

            Label titulo = new Label();
            titulo.Text = Programa.NOMBRE + " " + Programa.VERSION;
            titulo.Font = new Font("Segoe UI", 16F, FontStyle.Bold);
            titulo.ForeColor = Color.FromArgb(29, 78, 216);
            titulo.AutoSize = true;
            titulo.Location = new Point(24, 18);
            Controls.Add(titulo);

            Label sub = new Label();
            sub.Text = "Chat legal con la normativa uruguaya indexada y lectura de documentos (Word, PDF, planillas, ZIP e imágenes con OCR).\r\n" +
                       "Queda listo para usar sin internet y sin instalar nada más: Node.js y las dependencias viajan dentro de este instalador.";
            sub.ForeColor = Color.FromArgb(71, 85, 105);
            sub.AutoSize = false;
            sub.Size = new Size(512, 46);
            sub.Location = new Point(24, 58);
            Controls.Add(sub);

            Label l1 = new Label();
            l1.Text = "Carpeta de instalación:";
            l1.AutoSize = true;
            l1.ForeColor = Color.FromArgb(30, 41, 59);
            l1.Location = new Point(24, 116);
            Controls.Add(l1);

            txtDestino = new TextBox();
            txtDestino.Text = destinoInicial;
            txtDestino.Location = new Point(24, 138);
            txtDestino.Size = new Size(400, 26);
            Controls.Add(txtDestino);

            btnCambiar = new Button();
            btnCambiar.Text = "Cambiar...";
            btnCambiar.Location = new Point(432, 136);
            btnCambiar.Size = new Size(104, 28);
            btnCambiar.Click += delegate
            {
                using (FolderBrowserDialog d = new FolderBrowserDialog())
                {
                    d.Description = "Elegí la carpeta donde instalar " + Programa.NOMBRE;
                    d.SelectedPath = txtDestino.Text;
                    if (d.ShowDialog(this) == DialogResult.OK && d.SelectedPath.Length > 0)
                    {
                        txtDestino.Text = d.SelectedPath;
                    }
                }
            };
            Controls.Add(btnCambiar);

            chkAccesos = new CheckBox();
            chkAccesos.Text = "Crear accesos directos (Escritorio y Menú Inicio)";
            chkAccesos.Checked = true;
            chkAccesos.AutoSize = true;
            chkAccesos.Location = new Point(24, 180);
            Controls.Add(chkAccesos);

            chkAbrir = new CheckBox();
            chkAbrir.Text = "Abrir " + Programa.NOMBRE + " al terminar la instalación";
            chkAbrir.Checked = true;
            chkAbrir.AutoSize = true;
            chkAbrir.Location = new Point(24, 206);
            Controls.Add(chkAbrir);

            barra = new ProgressBar();
            barra.Location = new Point(24, 246);
            barra.Size = new Size(512, 22);
            barra.Minimum = 0;
            barra.Maximum = 100;
            Controls.Add(barra);

            lblEstado = new Label();
            lblEstado.Text = "Listo para instalar.";
            lblEstado.ForeColor = Color.FromArgb(71, 85, 105);
            lblEstado.AutoSize = false;
            lblEstado.Size = new Size(512, 20);
            lblEstado.Location = new Point(24, 274);
            Controls.Add(lblEstado);

            btnInstalar = new Button();
            btnInstalar.Text = "Instalar";
            btnInstalar.Location = new Point(336, 300);
            btnInstalar.Size = new Size(120, 30);
            btnInstalar.Click += new EventHandler(ClickInstalar);
            Controls.Add(btnInstalar);

            btnSalir = new Button();
            btnSalir.Text = "Salir";
            btnSalir.Location = new Point(464, 300);
            btnSalir.Size = new Size(72, 30);
            btnSalir.Click += delegate { Close(); };
            Controls.Add(btnSalir);
        }

        void ClickInstalar(object o, EventArgs e)
        {
            if (listo)
            {
                Instalador.IniciarApp(txtDestino.Text.Trim());
                Close();
                return;
            }
            if (instalando) return;

            string destino = txtDestino.Text.Trim();
            if (destino.Length == 0)
            {
                MessageBox.Show(this, "Elegí una carpeta de instalación.", Programa.NOMBRE,
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            try { destino = Path.GetFullPath(destino); }
            catch
            {
                MessageBox.Show(this, "La carpeta de instalación no es válida.", Programa.NOMBRE,
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            instalando = true;
            btnInstalar.Enabled = false;
            btnCambiar.Enabled = false;
            txtDestino.Enabled = false;
            lblEstado.Text = "Preparando la instalación...";

            Thread hilo = new Thread(delegate() { InstalarEnHilo(destino); });
            hilo.IsBackground = true;
            hilo.Start();
        }

        void InstalarEnHilo(string destino)
        {
            try
            {
                Instalador.Instalar(destino, new Action<int, string>(delegate(int p, string nombre)
                {
                    Actualizar(p, "Instalando... " + nombre);
                }));
                if (chkAccesos.Checked) Instalador.CrearAccesos(destino);
                bool abrir = chkAbrir.Checked;
                Terminar(true, destino, abrir, null);
            }
            catch (Exception ex)
            {
                Terminar(false, destino, false, ex.Message);
            }
        }

        void Actualizar(int p, string texto)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke(new Action(delegate
                {
                    if (IsDisposed) return;
                    if (p < 0) p = 0;
                    if (p > 100) p = 100;
                    barra.Value = p;
                    lblEstado.Text = texto;
                }));
            }
            catch { }
        }

        void Terminar(bool ok, string destino, bool abrir, string error)
        {
            try
            {
                BeginInvoke(new Action(delegate
                {
                    instalando = false;
                    if (ok)
                    {
                        listo = true;
                        barra.Value = 100;
                        lblEstado.Text = "Listo. " + Programa.NOMBRE + " quedó en: " + destino;
                        btnInstalar.Text = "Abrir";
                        btnInstalar.Enabled = true;
                        if (abrir)
                        {
                            Instalador.IniciarApp(destino);
                            Close();
                        }
                    }
                    else
                    {
                        lblEstado.Text = "No se pudo instalar.";
                        btnInstalar.Enabled = true;
                        btnCambiar.Enabled = true;
                        txtDestino.Enabled = true;
                        MessageBox.Show(this, "No se pudo instalar:\r\n" + error, Programa.NOMBRE,
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }
                }));
            }
            catch { }
        }
    }
}
