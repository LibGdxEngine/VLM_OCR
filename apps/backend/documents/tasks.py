import logging
import os
import pathlib

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.conf import settings

logger = logging.getLogger(__name__)


def _assert_safe_path(path: str) -> None:
    resolved = pathlib.Path(path).resolve()
    media_root = pathlib.Path(settings.MEDIA_ROOT).resolve()
    if not str(resolved).startswith(str(media_root) + os.sep) and resolved != media_root:
        raise ValueError(f'Path traversal attempt blocked: {path}')

HEADING_STYLES = {'Heading 1', 'Heading 2', 'Heading 3'}
HEADING_PREFIX = {'Heading 1': '#', 'Heading 2': '##', 'Heading 3': '###'}


def _runs_to_markdown(paragraph):
    parts = []
    for run in paragraph.runs:
        text = run.text
        if not text:
            continue
        if run.bold and run.italic:
            text = f'***{text}***'
        elif run.bold:
            text = f'**{text}**'
        elif run.italic:
            text = f'*{text}*'
        parts.append(text)
    return ''.join(parts)


def _is_numbered_list(paragraph):
    numPr = paragraph._p.find('.//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}numPr')
    if numPr is None:
        return False
    numFmt_elem = paragraph._p.find('.//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}numFmt')
    if numFmt_elem is not None:
        val = numFmt_elem.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val', '')
        return val in ('decimal', 'lowerLetter', 'upperLetter', 'lowerRoman', 'upperRoman')
    return False


def _table_to_markdown(table):
    rows = []
    for i, row in enumerate(table.rows):
        cells = [cell.text.replace('\n', ' ').strip() for cell in row.cells]
        rows.append('| ' + ' | '.join(cells) + ' |')
        if i == 0:
            rows.append('| ' + ' | '.join(['---'] * len(cells)) + ' |')
    return '\n'.join(rows)


def _flush_section(order_index, heading, lines, source_file):
    text = '\n'.join(lines).strip()
    if not text and not heading:
        return order_index
    from documents.models import DocxSection
    DocxSection.objects.create(
        project=source_file.project,
        source_file=source_file,
        order_index=order_index,
        heading=heading,
        markdown_text=text,
    )
    return order_index + 1


@shared_task(bind=True, max_retries=3)
def process_docx_file(self, source_file_id: str):
    from projects.models import SourceFile
    from documents.models import DocxSection

    try:
        source_file = SourceFile.objects.get(id=source_file_id)
    except SourceFile.DoesNotExist:
        logger.error(f"SourceFile {source_file_id} not found")
        return

    source_file.upload_status = 'processing'
    source_file.save(update_fields=['upload_status'])

    try:
        import docx

        _assert_safe_path(source_file.file.path)
        doc = docx.Document(source_file.file.path)
        DocxSection.objects.filter(source_file=source_file).delete()

        order_index = 0
        current_heading = ''
        current_lines = []

        body = doc.element.body
        for child in body:
            tag = child.tag.split('}')[-1] if '}' in child.tag else child.tag

            if tag == 'p':
                from docx.text.paragraph import Paragraph
                para = Paragraph(child, doc)
                style_name = para.style.name if para.style else ''

                if style_name in HEADING_STYLES:
                    order_index = _flush_section(
                        order_index, current_heading, current_lines, source_file
                    )
                    current_heading = para.text.strip()
                    current_lines = []
                elif style_name == 'List Paragraph':
                    text = _runs_to_markdown(para)
                    if text:
                        prefix = '1.' if _is_numbered_list(para) else '-'
                        current_lines.append(f'{prefix} {text}')
                else:
                    text = _runs_to_markdown(para)
                    if text:
                        current_lines.append(text)
                    else:
                        if current_lines and current_lines[-1] != '':
                            current_lines.append('')

            elif tag == 'tbl':
                from docx.table import Table
                table = Table(child, doc)
                md_table = _table_to_markdown(table)
                if md_table:
                    current_lines.append('')
                    current_lines.append(md_table)
                    current_lines.append('')

        _flush_section(order_index, current_heading, current_lines, source_file)

        source_file.upload_status = 'completed'
        source_file.save(update_fields=['upload_status'])
        logger.info(f"DOCX processing complete for {source_file_id}")

    except SoftTimeLimitExceeded:
        logger.error(f"DOCX processing timed out for {source_file_id}")
        source_file.upload_status = 'failed'
        source_file.save(update_fields=['upload_status'])
    except Exception as exc:
        logger.error(f"DOCX processing failed for {source_file_id}: {exc}", exc_info=True)
        source_file.upload_status = 'failed'
        source_file.save(update_fields=['upload_status'])
        raise self.retry(exc=exc, countdown=30)
