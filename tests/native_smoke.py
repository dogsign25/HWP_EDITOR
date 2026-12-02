"""Exercise the production binary on an isolated X11 display."""
import sys
from pathlib import Path
from subprocess import Popen, TimeoutExpired, check_output
from time import monotonic, sleep

import gi

gi.require_version("Atspi", "2.0")
gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Atspi, Gdk, GLib, Gtk

ROOT = Path(__file__).resolve().parents[1]


def descendants(node):
    if node is not None:
        yield node
        for index in range(node.get_child_count()):
            yield from descendants(node.get_child_at_index(index))


def wait_for(check, description):
    deadline = monotonic() + 12
    while monotonic() < deadline:
        value = check()
        if value:
            return value
        sleep(0.15)
    raise AssertionError(f"Timed out waiting for {description}")


def control(name, role=None):
    def find():
        desktop = Atspi.get_desktop(0)
        try:
            for index in range(desktop.get_child_count()):
                app = desktop.get_child_at_index(index)
                if app is None or app.get_name() != "openhwp-editor":
                    continue
                for node in descendants(app):
                    if node.get_name() == name and (role is None or node.get_role_name() == role):
                        return node
        except GLib.Error:
            # A chooser or page can disappear while AT-SPI is reading its children.
            return None
        return None

    return wait_for(find, name)


def xdotool(*args):
    return check_output(["xdotool", *args], text=True)


def focus_window(title):
    window = xdotool("search", "--name", f"^{title}$").splitlines()[0]
    xdotool("windowfocus", window)


def red_pixel_count(left=0, width=None):
    screen = Gdk.get_default_root_window()
    width = screen.get_width() - left if width is None else width
    pixels = Gdk.pixbuf_get_from_window(screen, left, 0, width, screen.get_height())
    data = pixels.get_pixels()
    stride = pixels.get_rowstride()
    channels = pixels.get_n_channels()
    return sum(
        data[index] > 220 and data[index + 1] < 60 and data[index + 2] < 60
        for y in range(pixels.get_height())
        for index in range(y * stride, y * stride + pixels.get_width() * channels, channels)
    )


def choose_file(path):
    focus_window("OpenHWP Editor")
    xdotool("key", "alt+o")
    control("Select File", "file chooser")
    focus_window("Select File")
    xdotool("key", "ctrl+l")
    sleep(0.25)
    xdotool("type", "--clearmodifiers", "--", str(path))
    sleep(0.25)
    xdotool("key", "Return")


def drag_source(paths):
    window = Gtk.Window(title="OpenHWP drag source")
    window.set_default_size(95, 70)
    window.move(1170, 113)
    button = Gtk.Button(label="Fixture")
    button.drag_source_set(Gdk.ModifierType.BUTTON1_MASK, [], Gdk.DragAction.COPY)
    button.drag_source_add_uri_targets()

    def provide_files(_button, _context, selection, _info, _time):
        selection.set_uris([path.as_uri() for path in paths])

    button.connect("drag-data-get", provide_files)
    window.add(button)
    window.show_all()
    Gtk.main()


def drop_files(*paths):
    with Popen([sys.executable, __file__, "--drag-source", *paths]) as source:
        try:
            check_output(["xdotool", "search", "--sync", "--name", "^OpenHWP drag source$"], timeout=10)
            xdotool(
                "mousemove", "1205", "145", "mousedown", "1", "sleep", ".2",
                "mousemove", "1190", "150", "sleep", ".25", "mousemove", "900", "200",
                "sleep", ".5", "mousemove", "650", "320", "sleep", ".5", "mouseup", "1",
            )
            sleep(0.25)
        finally:
            source.terminate()


def main(use_drop=False, use_thumbnails=False):
    with Popen([ROOT / "target/release/openhwp-editor"]) as app:
        try:
            control("한글 문서 열기", "heading")
            for extension in ("hwpx", "hwp", "hwpx"):
                path = ROOT / "tests" / "fixtures" / f"two-pages.{extension}"
                original = path.read_bytes()
                if use_drop:
                    drop_files(path)
                else:
                    choose_file(path)
                control(f"{path.name}, 1쪽")

                if use_thumbnails:
                    assert control("쪽 미리보기", "push button").do_action(0)
                    wait_for(lambda: red_pixel_count(width=150) > 10, "embedded PNG in page 2 thumbnail")
                    assert control("2쪽으로 이동", "push button").do_action(0)
                else:
                    focus_window("OpenHWP Editor")
                    xdotool("key", "Right")
                control(f"{path.name}, 2쪽")
                preview_width = 150 if use_thumbnails else 0
                wait_for(lambda: red_pixel_count(left=preview_width) > 100, "embedded PNG on page 2")
                if use_thumbnails:
                    assert control("1쪽으로 이동", "push button").do_action(0)
                    control(f"{path.name}, 1쪽")
                    wait_for(lambda: red_pixel_count(left=preview_width) == 0, "first page redraw")
                    assert control("2쪽으로 이동", "push button").do_action(0)
                    control(f"{path.name}, 2쪽")
                    wait_for(lambda: red_pixel_count(left=preview_width) > 100, "cached page 2 PNG")

                assert control("파일 닫기", "push button").do_action(0)
                control("한글 문서 열기", "heading")
                wait_for(lambda: red_pixel_count() == 0, "closed page to disappear")
                assert path.read_bytes() == original
                action = "끌어 놓기" if use_drop else "파일 선택"
                navigation = " → 2쪽 썸네일" if use_thumbnails else ""
                print(f"{extension}: {action} → 1쪽{navigation} → 2쪽 내장 PNG → 닫기", flush=True)
        finally:
            app.terminate()
            try:
                app.wait(timeout=5)
            except TimeoutExpired:
                app.kill()
                app.wait()


def check_automatic_flow():
    with Popen([ROOT / "target/release/openhwp-editor"]) as app:
        try:
            control("한글 문서 열기", "heading")
            for extension in ("hwp", "hwpx"):
                path = ROOT / "tests" / "fixtures" / f"automatic-flow.{extension}"
                original = path.read_bytes()
                drop_files(path)
                control(f"{path.name}, 1쪽")
                focus_window("OpenHWP Editor")
                xdotool("key", "End")
                control(f"{path.name}, 3쪽")
                assert control("쪽 미리보기", "push button").do_action(0)
                assert control("1쪽으로 이동", "push button").do_action(0)
                control(f"{path.name}, 1쪽")
                assert control("파일 닫기", "push button").do_action(0)
                control("한글 문서 열기", "heading")
                assert path.read_bytes() == original
                print(f"{extension}: 자동 분할 3쪽 → 마지막 쪽 → 썸네일로 첫 쪽 → 닫기", flush=True)
        finally:
            app.terminate()
            try:
                app.wait(timeout=5)
            except TimeoutExpired:
                app.kill()
                app.wait()


if __name__ == "__main__":
    if sys.argv[1:2] == ["--drag-source"]:
        drag_source([Path(path) for path in sys.argv[2:]])
    elif "--flow" in sys.argv[1:]:
        check_automatic_flow()
    else:
        main(use_drop="--drop" in sys.argv[1:], use_thumbnails="--thumbnails" in sys.argv[1:])
