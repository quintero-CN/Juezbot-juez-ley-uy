// JuezLeyUY.exe — lanzador de Juez Ley UY (DERECHO/JURISPRUDENCIA-UY).
//
// Compilado por scripts/instalador.mjs con csc.exe (C# 5, .NET Framework 4.x).
// Qué hace al abrirse:
//   1. Si el servidor ya responde en 127.0.0.1:4100-4109, solo abre el navegador.
//   2. Si no, arranca node.exe (el que viaja al lado) con server.js, en su carpeta.
//   3. Espera hasta 60 s a que /api/salud conteste y abre http://127.0.0.1:<puerto>/.
// No usa consola visible: es /target:winexe.

using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace JuezLeyUY
{
    static class Lanzador
    {
        const string Titulo = "Juez Ley UY";

        [STAThread]
        static void Main()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string server = Path.Combine(baseDir, "server.js");
            if (!File.Exists(server))
            {
                MessageBox.Show(
                    "No se encontró server.js junto a este lanzador.\r\n" +
                    "Reinstalá con JuezLeyUY-Setup o abrí el acceso correcto.",
                    Titulo, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            // 1) ¿Ya está corriendo?
            int activo = PuertoActivo();
            if (activo > 0) { Abrir(activo); return; }

            // 2) Arrancar el servidor con el node.exe que viaja al lado.
            string node = Path.Combine(baseDir, "node.exe");
            if (!File.Exists(node)) node = BuscarEnPath("node.exe");
            if (node == null)
            {
                MessageBox.Show(
                    "No se encontró Node.js (node.exe).\r\n" +
                    "Usá el instalador JuezLeyUY-Setup, que ya lo incluye.",
                    Titulo, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            ProcessStartInfo psi = new ProcessStartInfo(node, "\"" + server + "\"");
            psi.WorkingDirectory = baseDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            try
            {
                Process.Start(psi);
            }
            catch (Exception e)
            {
                MessageBox.Show("No se pudo iniciar el servidor:\r\n" + e.Message,
                    Titulo, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            // 3) Esperar a que conteste (el índice de leyes tarda unos segundos).
            for (int i = 0; i < 120; i++)
            {
                Thread.Sleep(500);
                activo = PuertoActivo();
                if (activo > 0) break;
            }

            if (activo <= 0)
            {
                MessageBox.Show(
                    "El servidor local no respondió en 60 segundos.\r\n" +
                    "Probá abrir de nuevo el lanzador; si sigue igual, ejecutá server.js a mano " +
                    "para ver el error.",
                    Titulo, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            Abrir(activo);
        }

        static int PuertoActivo()
        {
            for (int p = 4100; p <= 4109; p++)
            {
                if (Responde(p)) return p;
            }
            return 0;
        }

        static bool Responde(int puerto)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + puerto + "/api/salud");
                req.Timeout = 1500;
                req.ReadWriteTimeout = 1500;
                req.Proxy = null;
                using (HttpWebResponse r = (HttpWebResponse)req.GetResponse())
                {
                    if (r.StatusCode != HttpStatusCode.OK) return false;
                    using (StreamReader sr = new StreamReader(r.GetResponseStream()))
                    {
                        string cuerpo = sr.ReadToEnd();
                        // Sólo cuenta si es NUESTRO servidor (el JSON trae "estado").
                        return cuerpo.IndexOf("\"estado\"") >= 0;
                    }
                }
            }
            catch { return false; }
        }

        static void Abrir(int puerto)
        {
            try { Process.Start("http://127.0.0.1:" + puerto + "/"); }
            catch { }
        }

        static string BuscarEnPath(string nombre)
        {
            string path = Environment.GetEnvironmentVariable("PATH");
            if (path == null) return null;
            foreach (string parte in path.Split(';'))
            {
                string dir = parte.Trim();
                if (dir.Length == 0) continue;
                try
                {
                    string p = Path.Combine(dir, nombre);
                    if (File.Exists(p)) return p;
                }
                catch { }
            }
            return null;
        }
    }
}
