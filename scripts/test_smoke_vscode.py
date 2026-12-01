import importlib.util
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch

from playwright.sync_api import Error

spec = importlib.util.spec_from_file_location("smoke_vscode", Path(__file__).with_name("smoke-vscode.py"))
smoke_vscode = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke_vscode)


class WebviewTest(unittest.TestCase):
    def test_detached_frame_is_retried(self):
        for operation in ("count", "visibility"):
            with self.subTest(operation=operation):
                old_frame = MagicMock()
                old_frame.is_detached.return_value = False
                locator = old_frame.locator.return_value
                locator.count.return_value = 1
                if operation == "count":
                    locator.count.side_effect = Error("Locator.count: Frame was detached")
                else:
                    locator.first.is_visible.side_effect = Error("Locator.is_visible: Frame was detached")
                new_frame = MagicMock()
                new_frame.is_detached.return_value = False
                new_frame.locator.return_value.count.return_value = 1
                new_frame.locator.return_value.first.is_visible.return_value = True
                page = MagicMock()
                type(page).frames = property(lambda self: [old_frame] if not self.wait_for_timeout.called else [new_frame])

                self.assertIs(smoke_vscode.webview(page, "#prompt"), new_frame)
                page.wait_for_timeout.assert_called_once_with(100)

    def test_title_disambiguates_multiple_visible_canvases(self):
        wrong, correct = MagicMock(), MagicMock()
        for frame, title in ((wrong, "Other"), (correct, "Wanted")):
            frame.is_detached.return_value = False
            frame.locator.return_value.count.return_value = 1
            frame.locator.return_value.first.is_visible.return_value = True
            frame.locator.return_value.text_content.return_value = title
        page = MagicMock()
        page.frames = [wrong, correct]
        self.assertIs(smoke_vscode.webview(page, "#build", title="Wanted"), correct)


    def test_other_playwright_errors_are_not_hidden(self):
        frame = MagicMock()
        frame.is_detached.return_value = False
        frame.locator.return_value.count.side_effect = Error("Invalid selector")
        page = MagicMock()
        page.frames = [frame]
        with self.assertRaisesRegex(Error, "Invalid selector"):
            smoke_vscode.webview(page, "[")

    def test_closed_child_target_is_retried_while_workbench_remains_live(self):
        for operation in ("count", "visibility", "title"):
            with self.subTest(operation=operation):
                stale, fresh = MagicMock(), MagicMock()
                for frame in (stale, fresh):
                    frame.is_detached.return_value = False
                    frame.locator.return_value.count.return_value = 1
                    frame.locator.return_value.first.is_visible.return_value = True
                error = Error("Locator.count: Target page, context or browser has been closed")
                locator = stale.locator.return_value
                if operation == "count":
                    locator.count.side_effect = error
                elif operation == "visibility":
                    locator.first.is_visible.side_effect = error
                else:
                    locator.text_content.side_effect = error
                fresh.locator.return_value.text_content.return_value = "Wanted"
                page = MagicMock()
                page.is_closed.return_value = False
                page.context.browser.is_connected.return_value = True
                type(page).frames = property(lambda self: [fresh] if self.wait_for_timeout.called else [stale])
                self.assertIs(smoke_vscode.webview(page, "#native-graph", title="Wanted"), fresh)
                page.wait_for_timeout.assert_called_once_with(100)

    def test_real_workbench_closure_is_not_hidden(self):
        for reason in ("main", "page", "browser"):
            with self.subTest(reason=reason):
                frame = MagicMock()
                frame.is_detached.return_value = False
                frame.locator.return_value.count.side_effect = Error("Locator.count: Target page, context or browser has been closed")
                page = MagicMock()
                page.frames = [frame]
                page.is_closed.return_value = False
                page.context.browser.is_connected.return_value = True
                if reason == "main":
                    page.main_frame = frame
                elif reason == "page":
                    page.is_closed.return_value = True
                else:
                    page.context.browser.is_connected.return_value = False
                with self.assertRaisesRegex(Error, "Target page"):
                    smoke_vscode.webview(page, "#native-graph")
                page.wait_for_timeout.assert_not_called()

    def test_already_detached_child_is_not_queried(self):
        stale, fresh = MagicMock(), MagicMock()
        stale.is_detached.return_value = True
        fresh.is_detached.return_value = False
        fresh.locator.return_value.count.return_value = 1
        fresh.locator.return_value.first.is_visible.return_value = True
        page = MagicMock()
        page.frames = [stale, fresh]
        self.assertIs(smoke_vscode.webview(page, "#native-graph"), fresh)
        stale.locator.assert_not_called()

    def test_missing_control_times_out(self):
        page = MagicMock()
        page.frames = []
        with patch.object(smoke_vscode.time, "monotonic", side_effect=[0, 0, 31]):
            with self.assertRaisesRegex(AssertionError, "Webview control did not appear: #prompt"):
                smoke_vscode.webview(page, "#prompt")


if __name__ == "__main__":
    unittest.main()
